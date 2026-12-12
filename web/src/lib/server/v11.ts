/**
 * v11 server work (Admin SDK over REST):
 *  • handleTerritoryCapture (POST /.netlify/functions/territory-capture) — a finished walk becomes area here, not in
 *    the app: fair play (fake GPS), the night ban, the daily limit, forts, revenge and flag falls run in one
 *    transaction, and only this function may write areas, walks' results and the map ticker (firestore.rules);
 *  • handleFlagRemove (POST /.netlify/functions/flag-remove) — an admin takes down a reported flag.
 */
import { runCapture, settleDefense, type CaptureDB, type CaptureInput } from "../game/capture";
import { DomainError } from "../domain/permissions";
import { seasonOf, type TracePoint } from "../domain/territory";
import type { FlagRecord, Group, LiveWalk, Mission, Notification, Submission, Territory, TerritoryCapture, UserProfile } from "../domain/types";
import { adminDb, adminReady, caller, notConfigured, tooMany } from "./admin";
import type { Firestore, Transaction } from "./firestore-rest";
import { pushNotification } from "./push";

const json = (body: unknown, status = 200) => Response.json(body, { status });
const DAY = 86_400_000;
const MAX_POINTS = 6000;

/** Only well-formed numbers get through; anything else makes the walk invalid. */
export function cleanCaptureInput(raw: unknown): CaptureInput | null {
  const a = (raw ?? {}) as Record<string, unknown>;
  if (!Array.isArray(a.trace) || a.trace.length > MAX_POINTS) return null;
  const fin = (v: unknown) => typeof v === "number" && Number.isFinite(v);
  const trace: TracePoint[] = [];
  for (const p of a.trace as Record<string, unknown>[]) {
    if (!p || !fin(p.lat) || !fin(p.lng) || !fin(p.t)) return null;
    const lat = p.lat as number, lng = p.lng as number;
    if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
    trace.push({ lat, lng, t: p.t as number, acc: fin(p.acc) ? (p.acc as number) : null });
  }
  const m = (a.motion ?? null) as Record<string, unknown> | null;
  const motion = m && fin(m.windows) && fin(m.still) && (m.windows as number) >= 0 && (m.still as number) >= 0 && (m.still as number) <= (m.windows as number)
    ? { windows: Math.min(100_000, m.windows as number), still: m.still as number } : null;
  return {
    trace, forceClose: a.forceClose === true, steps: fin(a.steps) && (a.steps as number) >= 0 ? (a.steps as number) : null,
    mock: a.mock === true, source: a.source === "app" ? "app" : "web", motion,
  };
}

const boxOf = (trace: TracePoint[]) => {
  let w = 180, s = 90, e = -180, n = -90;
  for (const p of trace) { w = Math.min(w, p.lng); e = Math.max(e, p.lng); s = Math.min(s, p.lat); n = Math.max(n, p.lat); }
  return [w, s, e, n];
};
/** ~110 m around the walk: areas this close can be taken from or become neighbours. */
const nearBox = (a: number[], b: number[], pad = 0.0012) => a.length === 4 && b.length === 4 && a[0] <= b[2] + pad && b[0] <= a[2] + pad && a[1] <= b[3] + pad && b[1] <= a[3] + pad;
const plain = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

/** Writes every document that is new or changed between two copies of a collection. */
function writeChanges(db: Firestore, tx: Transaction, name: string, before: { id: string }[], after: { id: string }[]) {
  const prev = new Map(before.map((d) => [d.id, JSON.stringify(d)]));
  const out: { id: string }[] = [];
  for (const d of after) {
    const cur = JSON.stringify(d);
    if (prev.get(d.id) === cur) continue;
    tx.set(db.doc(`${name}/${d.id}`), JSON.parse(cur) as object);
    out.push(d);
  }
  return out;
}

export async function handleTerritoryCapture(req: Request): Promise<Response> {
  if (!adminReady()) return notConfigured();
  const uid = await caller(req);
  if (!uid) return json({ error: "e.signIn" }, 401);
  if (tooMany(`capture:${uid}`, 6)) return json({ error: "g.e.slow" }, 429);
  const input = cleanCaptureInput(await req.json().catch(() => null));
  if (!input) return json({ error: "e.generic" }, 400);
  const db = adminDb();
  const now = Date.now();
  const season = seasonOf(now);
  const box = boxOf(input.trace);

  // Read-only inputs (outside the transaction)
  const [missions, myGroups, myCaps] = await Promise.all([
    db.collection("missions").where("status", "==", "published").get().then((s) => s.docs.map((d) => d.data() as Mission)),
    db.collection("groups").where("members", "array-contains", uid).get().then((s) => s.docs.map((d) => d.data() as Group)),
    db.collection("territoryCaptures").where("userId", "==", uid).get().then((s) => s.docs.map((d) => d.data() as TerritoryCapture).filter((c) => now - Date.parse(c.createdAt) < DAY)),
  ]);

  try {
    const { result, notes } = await db.runTransaction(async (tx) => {
      const me = (await tx.get(db.doc(`users/${uid}`))).data() as UserProfile | undefined;
      if (!me) throw new DomainError("forbidden", "e.signIn");
      const territories = (await tx.get(db.collection("territories").where("season", "==", season))).docs.map((d) => d.data() as Territory);
      const myWalk = (await tx.get(db.doc(`walks/${uid}`))).data() as LiveWalk | undefined;
      const partnerWalk = myWalk?.partner ? ((await tx.get(db.doc(`walks/${myWalk.partner}`))).data() as LiveWalk | undefined) : undefined;
      // the people whose areas this walk can touch: their names, notice settings and approved work (forts)
      const near = territories.filter((t) => t.userId !== uid && t.areaM2 > 0 && nearBox(t.bbox, box));
      const owners = [...new Set(near.map((t) => t.userId))];
      const [others, subs] = await Promise.all([
        Promise.all(owners.map((id) => db.doc(`users/${id}`).get().then((s) => s.data() as UserProfile | undefined))),
        Promise.all(owners.map((id) => db.collection("submissions").where("userId", "==", id).get()
          .then((s) => s.docs.map((d) => d.data() as Submission).filter((x) => x.verificationStatus === "approved" && x.reviewedAt && now - Date.parse(x.reviewedAt) < 2 * DAY)))),
      ]);
      const cdb: CaptureDB = {
        users: plain([me, ...others.filter((x): x is UserProfile => Boolean(x))]),
        territories: plain(territories),
        territoryCaptures: plain(myCaps),
        walks: plain([myWalk, partnerWalk].filter((x): x is LiveWalk => Boolean(x))),
        feed: [], missions, groups: plain(myGroups), groupMessages: [], notifications: [], audits: [],
        submissions: subs.flat(),
      };
      const before = { users: plain(cdb.users), territories: plain(cdb.territories), territoryCaptures: plain(cdb.territoryCaptures) };
      const result = runCapture(cdb, uid, input, { now, server: true, device: req.headers.get("user-agent")?.slice(0, 120) ?? null });
      writeChanges(db, tx, "territories", before.territories, cdb.territories);
      writeChanges(db, tx, "territoryCaptures", before.territoryCaptures, cdb.territoryCaptures);
      // only my own profile can change (the season run); nobody else's
      writeChanges(db, tx, "users", before.users.filter((x) => x.id === uid), cdb.users.filter((x) => x.id === uid));
      writeChanges(db, tx, "feed", [], cdb.feed);
      writeChanges(db, tx, "groupMessages", [], cdb.groupMessages);
      writeChanges(db, tx, "audits", [], cdb.audits);
      const notes = writeChanges(db, tx, "notifications", [], cdb.notifications) as Notification[];
      return { result, notes };
    });
    // phone pushes (and the email for the few that need one) for the notices this walk caused
    await Promise.all(notes.map((n) => pushNotification(db, n)));
    return json(result);
  } catch (e) {
    if (e instanceof DomainError) return json({ error: e.message }, 403);
    console.error("[territory-capture]", (e as Error).message);
    return json({ error: "e.saveFailed" }, 500);
  }
}

/** v13: the caller's lost ground comes back when approved work (submitted within 24 h of the loss) is on file. */
export async function handleTerritoryDefend(req: Request): Promise<Response> {
  if (!adminReady()) return notConfigured();
  const uid = await caller(req);
  if (!uid) return json({ error: "e.signIn" }, 401);
  if (tooMany(`defend:${uid}`, 12)) return json({ error: "g.e.slow" }, 429);
  const db = adminDb();
  const now = Date.now();
  const season = seasonOf(now);
  try {
    const { won, notes } = await db.runTransaction(async (tx) => {
      const mine = (await tx.get(db.collection("territories").where("userId", "==", uid))).docs.map((d) => d.data() as Territory).find((t) => t.season === season);
      if (!mine?.pending?.length) return { won: 0, notes: [] as Notification[] };
      const takers = [...new Set(mine.pending.map((p) => p.by))];
      const territories = [mine, ...(await Promise.all(takers.map((id) => tx.get(db.doc(`territories/${season}_${id}`)).then((s) => s.data() as Territory | undefined)))).filter((x): x is Territory => Boolean(x))];
      const subs = (await tx.get(db.collection("submissions").where("userId", "==", uid))).docs.map((d) => d.data() as Submission);
      const users = (await Promise.all([uid, ...takers].map((id) => tx.get(db.doc(`users/${id}`)).then((s) => s.data() as UserProfile | undefined)))).filter((x): x is UserProfile => Boolean(x));
      const cdb = { territories: plain(territories), notifications: [] as Notification[], submissions: subs, users: plain(users) };
      const before = plain(cdb.territories);
      const won = settleDefense(cdb, uid, now);
      if (won) {
        writeChanges(db, tx, "territories", before, cdb.territories);
        const notes = writeChanges(db, tx, "notifications", [], cdb.notifications) as Notification[];
        return { won, notes };
      }
      return { won: 0, notes: [] as Notification[] };
    });
    await Promise.all(notes.map((n) => pushNotification(db, n)));
    return json({ won });
  } catch (e) {
    console.error("[territory-defend]", (e as Error).message);
    return json({ error: "e.saveFailed" }, 500);
  }
}

/* ───────────── 13 · flag moderation ───────────── */

/** An admin takes a reported flag down: the gallery entry goes, the owner (or group) flies no flag until they draw a new one. */
export async function handleFlagRemove(req: Request): Promise<Response> {
  if (!adminReady()) return notConfigured();
  const uid = await caller(req);
  if (!uid) return json({ error: "e.signIn" }, 401);
  const body = (await req.json().catch(() => ({}))) as { id?: unknown; note?: unknown };
  const id = typeof body.id === "string" ? body.id.slice(0, 120) : "";
  const note = typeof body.note === "string" ? body.note.slice(0, 300) : "";
  if (!/^[ug]_[\w-]+$/.test(id)) return json({ error: "e.generic" }, 400);
  const db = adminDb();
  const admin = (await db.doc(`users/${uid}`).get()).data() as UserProfile | undefined;
  if (!admin || admin.status !== "active" || (admin.role !== "admin" && admin.role !== "super_admin")) return json({ error: "e.adminOnly" }, 403);
  const at = new Date().toISOString();
  try {
    const note2 = await db.runTransaction(async (tx) => {
      const f = (await tx.get(db.doc(`flags/${id}`))).data() as FlagRecord | undefined;
      if (!f) throw new DomainError("not_found", "e.notFound");
      let to: string | null = null;
      if (f.kind === "user") {
        const u = (await tx.get(db.doc(`users/${f.ownerId}`))).data() as UserProfile | undefined;
        if (u?.look?.pixel) tx.update(db.doc(`users/${u.id}`), { look: { ...u.look, pixel: null }, updatedAt: at });
        to = f.ownerId;
      } else {
        const g = (await tx.get(db.doc(`groups/${f.ownerId}`))).data() as Group | undefined;
        if (g) { tx.update(db.doc(`groups/${g.id}`), { flag: null }); to = g.ownerId; }
      }
      tx.delete(db.doc(`flags/${id}`));
      // the same picture (or one ≥90% like it) cannot be raised again by anyone
      const banId = `${id}_${Date.parse(at)}`;
      tx.set(db.doc(`flagBans/${banId}`), { id: banId, flagId: id, data: f.data, at, by: uid });
      const auditId = globalThis.crypto.randomUUID();
      tx.set(db.doc(`audits/${auditId}`), {
        id: auditId, actor: uid, actorRole: admin.role, action: "flag.remove", resource: "flags", resourceId: id, timestamp: at, detail: note, ipAddress: null, device: null,
      });
      if (!to) return null;
      const n: Notification = { id: globalThis.crypto.randomUUID(), userId: to, type: "system", title: "n.flagRemoved", message: JSON.stringify({ name: f.name }), link: "/app/flags", read: false, createdAt: at };
      tx.set(db.doc(`notifications/${n.id}`), n);
      return n;
    });
    if (note2) await pushNotification(db, note2);
    return json({ ok: true });
  } catch (e) {
    if (e instanceof DomainError) return json({ error: e.message }, 404);
    console.error("[flag-remove]", (e as Error).message);
    return json({ error: "e.saveFailed" }, 500);
  }
}

/* ───────────── 12 · errors from people's phones ───────────── */

/** A browser reports an error (no sign-in needed; a few per minute per address). The same error is counted, not stored again. */
export async function handleClientError(req: Request): Promise<Response> {
  if (!adminReady()) return new Response(null, { status: 204 });
  const ip = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for") ?? "?";
  if (tooMany(`cerr:${ip}`, 10)) return new Response(null, { status: 204 });
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const str = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : "");
  const id = str(b?.id, 24).replace(/[^a-z0-9]/g, "");
  const message = str(b?.message, 300);
  if (!id || !message) return new Response(null, { status: 204 });
  const db = adminDb();
  const now = new Date().toISOString();
  try {
    await db.runTransaction(async (tx) => {
      const ref = db.doc(`clientErrors/${id}`);
      const old = (await tx.get(ref)).data() as { count?: number; firstAt?: string } | undefined;
      tx.set(ref, {
        id, message, stack: str(b?.stack, 1500), path: str(b?.path, 120), ua: str(b?.ua, 180), release: str(b?.release, 40),
        count: (old?.count ?? 0) + 1, firstAt: old?.firstAt ?? now, lastAt: now,
      });
    });
  } catch (e) { console.error("[client-error]", (e as Error).message); }
  return new Response(null, { status: 204 });
}

/** The admin's list: the errors seen in the last 14 days, most recent first. */
export async function handleClientErrors(req: Request): Promise<Response> {
  if (!adminReady()) return notConfigured();
  const uid = await caller(req);
  if (!uid) return json({ error: "e.signIn" }, 401);
  const db = adminDb();
  const me = (await db.doc(`users/${uid}`).get()).data() as UserProfile | undefined;
  if (!me || me.status !== "active" || (me.role !== "admin" && me.role !== "super_admin")) return json({ error: "e.adminOnly" }, 403);
  const since = Date.now() - 14 * DAY;
  const list = (await db.collection("clientErrors").get()).docs.map((d) => d.data() as { lastAt: string })
    .filter((x) => Date.parse(x.lastAt) > since).sort((a, b) => Date.parse(b.lastAt) - Date.parse(a.lastAt)).slice(0, 100);
  return json({ list });
}


/* ───────────── 13 · how fast pages load on people's phones ───────────── */

const bucket = (ms: number) => (ms < 1000 ? "b1" : ms < 2500 ? "b2" : ms < 4000 ? "b3" : "b4");

/** A browser reports how long a page took (no sign-in; sampled by the browser, a few per minute per address). Only counts are kept. */
export async function handleClientPerf(req: Request): Promise<Response> {
  if (!adminReady()) return new Response(null, { status: 204 });
  const ip = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for") ?? "?";
  if (tooMany(`perf:${ip}`, 12)) return new Response(null, { status: 204 });
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 && v < 120_000 ? Math.round(v) : null);
  const path = (typeof b?.path === "string" ? b.path : "/").replace(/[^a-zA-Z0-9/_-]/g, "").split("/").slice(0, 3).join("/").slice(0, 40) || "/";
  const lcp = num(b?.lcp) ?? num(b?.load);
  if (lcp === null) return new Response(null, { status: 204 });
  const day = new Date().toISOString().slice(0, 10);
  const db = adminDb();
  try {
    await db.runTransaction(async (tx) => {
      const ref = db.doc(`perfStats/${day}_${path.replace(/\//g, "~") || "root"}`);
      const old = (await tx.get(ref)).data() as Record<string, number> | undefined;
      const k = bucket(lcp);
      tx.set(ref, {
        day, path, n: (old?.n ?? 0) + 1, sumLcp: (old?.sumLcp ?? 0) + lcp, maxLcp: Math.max(old?.maxLcp ?? 0, lcp),
        sumTtfb: (old?.sumTtfb ?? 0) + (num(b?.ttfb) ?? 0), slow: (old?.slow ?? 0) + (b?.lite ? 1 : 0),
        b1: (old?.b1 ?? 0) + (k === "b1" ? 1 : 0), b2: (old?.b2 ?? 0) + (k === "b2" ? 1 : 0), b3: (old?.b3 ?? 0) + (k === "b3" ? 1 : 0), b4: (old?.b4 ?? 0) + (k === "b4" ? 1 : 0),
      });
    });
  } catch (e) { console.error("[client-perf]", (e as Error).message); }
  return new Response(null, { status: 204 });
}

/** The admin's list: the slowest pages of the last 7 days (average and share of loads over 4 s). */
export async function handlePerfStats(req: Request): Promise<Response> {
  if (!adminReady()) return notConfigured();
  const uid = await caller(req);
  if (!uid) return json({ error: "e.signIn" }, 401);
  const db = adminDb();
  const me = (await db.doc(`users/${uid}`).get()).data() as UserProfile | undefined;
  if (!me || me.status !== "active" || (me.role !== "admin" && me.role !== "super_admin")) return json({ error: "e.adminOnly" }, 403);
  const since = new Date(Date.now() - 7 * DAY).toISOString().slice(0, 10);
  const rows = (await db.collection("perfStats").where("day", ">=", since).get()).docs.map((d) => d.data() as Record<string, number | string>);
  const by = new Map<string, { path: string; n: number; sum: number; max: number; b4: number }>();
  for (const r of rows) {
    const k = String(r.path);
    const x = by.get(k) ?? { path: k, n: 0, sum: 0, max: 0, b4: 0 };
    x.n += Number(r.n); x.sum += Number(r.sumLcp); x.max = Math.max(x.max, Number(r.maxLcp)); x.b4 += Number(r.b4);
    by.set(k, x);
  }
  const list = [...by.values()].filter((x) => x.n >= 3).map((x) => ({ path: x.path, n: x.n, avgMs: Math.round(x.sum / x.n), maxMs: x.max, slowPct: Math.round((100 * x.b4) / x.n) }))
    .sort((a, b) => b.avgMs - a.avgMs).slice(0, 30);
  return json({ list });
}
