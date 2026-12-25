/**
 * v20 · "Care": problems people point out, 5-minute jobs, planted trees that are checked again, and the waiting list.
 *
 * Every rule lives here once. It runs on the server with Firestore (lib/server/care.ts) and, in the demo, in the
 * browser over the local database (./client.ts). Browsers never read or write these collections directly, so the
 * security rules stay as they are.
 */
import { distanceM } from "../domain/checks";
import { DomainError } from "../domain/permissions";
import { MICRO_REWARD } from "../domain/rewards";
import type { Category, Lang, Mission, MissionParticipant, Notification, Organization, Submission, UserProfile } from "../domain/types";
import { MICRO, type MicroKind } from "./micro";

const DAY = 86_400_000;

/* ───────────── records ───────────── */

export const ISSUE_KINDS = ["trash", "water", "green", "play", "animals", "other"] as const;
export type IssueKind = (typeof ISSUE_KINDS)[number];
export const ISSUE_CATEGORY: Record<IssueKind, Category> = { trash: "environment", water: "water", green: "environment", play: "community", animals: "animals", other: "community" };
/** Votes (the author's included) after which organizations in the region are told. */
export const ISSUE_READY = 5;
export const ISSUES_PER_DAY = 5;
/** Complaints from different people that hide a problem until an admin looks. */
export const ISSUE_FLAGS = 3;

export interface Issue {
  id: string; userId: string; author: string; title: string; kind: IssueKind; note: string; lat: number; lng: number; place: string; province: string; district: string;
  photoId: string | null; votes: string[]; flags: string[]; status: "open" | "planned" | "fixed" | "hidden"; missionId: string | null; createdAt: string; readyAt: string | null; fixedAt: string | null;
}

export const TREE_CHECKS = [1, 3, 12] as const;
export const TREE_KINDS = ["fruit", "shade", "conifer", "shrub"] as const;
export type TreeKind = (typeof TREE_KINDS)[number];
export type TreeState = "alive" | "weak" | "gone";
export const TREE_COINS = 5;
export const TREE_NEAR_M = 120;
const NEVER = "9999-12-31T00:00:00.000Z";
export interface TreeCheck { month: number; state: TreeState; by: string; byName: string; at: string; photoId: string }
export interface Tree {
  id: string; userId: string; author: string; kind: TreeKind; name: string; lat: number; lng: number; province: string; plantedAt: string; createdAt: string; photoId: string;
  checks: TreeCheck[]; dueAt: string; dueMonth: number | null; reminded: string | null; missionId: string | null;
}
export interface WaitRow { id: string; missionId: string; userId: string; at: string; status: "waiting" | "in" | "left" }
export interface CarePhoto { id: string; full: string; thumb: string; at: string }

/* ───────────── the store it runs on ───────────── */

export type Where = [field: string, op: "==" | "in" | "<=", value: unknown];
export interface Reader {
  get<T>(col: string, id: string): Promise<T | undefined>;
  list<T>(col: string, where: Where[], max?: number): Promise<T[]>;
}
/** Reads first, then writes (a Firestore transaction does not see its own writes). */
export interface Tx extends Reader {
  set(col: string, id: string, data: object): void;
  patch(col: string, id: string, data: object): void;
  remove(col: string, id: string): void;
  notify(userId: string, type: Notification["type"], key: string, values: Record<string, unknown>, link: string): void;
}
export interface Store extends Reader { run<T>(fn: (tx: Tx) => Promise<T>): Promise<T> }

/* ───────────── small helpers ───────────── */

type Args = Record<string, unknown>;
const str = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const id = (v: unknown) => { const s = typeof v === "string" ? v : ""; if (!/^[\w-]{4,90}$/.test(s)) throw new DomainError("not_found", "e.notFound"); return s; };
const point = (a: Args) => {
  const lat = Number(a.lat), lng = Number(a.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) throw new DomainError("validation", "cr.e.place");
  return { lat: +lat.toFixed(6), lng: +lng.toFixed(6) };
};
const photo = (a: Args): Omit<CarePhoto, "id" | "at"> => {
  const p = a.photo as { full?: unknown; thumb?: unknown } | undefined;
  const ok = (v: unknown, max: number): v is string => typeof v === "string" && v.length <= max && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(v);
  if (!p || !ok(p.full, 340_000) || !ok(p.thumb, 60_000)) throw new DomainError("validation", "cr.e.photo");
  return { full: p.full, thumb: p.thumb };
};
const isAdmin = (u: UserProfile) => u.role === "admin" || u.role === "super_admin";
const firstName = (u: UserProfile) => u.fullName.trim().split(/\s+/)[0] || "WORFIX";
const verified = (u: UserProfile) => u.emailVerified || Boolean(u.telegramId) || u.phoneVerified === true;
function mustVolunteer(u: UserProfile) {
  if (u.role !== "volunteer") throw new DomainError("forbidden", "e.volunteersOnly");
  if (!verified(u)) throw new DomainError("unverified_email", "e.verifyFirst");
  if (!u.onboarded) throw new DomainError("invalid_state", "e.profileFirst");
}
async function person(r: Reader, uid: string) {
  const u = await r.get<UserProfile>("users", uid);
  if (!u) throw new DomainError("not_found", "e.signIn");
  if (u.status !== "active") throw new DomainError("suspended", "e.suspended");
  return u;
}
const uuid = () => globalThis.crypto.randomUUID();
const addMonths = (iso: string, n: number) => { const d = new Date(iso); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString(); };
/** The calendar day in Tashkent (UTC+5). */
export const localDay = (now: number) => new Date(now + 5 * 3_600_000).toISOString().slice(0, 10);

/** The next check of a tree: a milestone nobody checked yet; when several have passed, only the latest one counts. */
export function nextTreeCheck(plantedAt: string, checks: Pick<TreeCheck, "month" | "state">[], now: number): { month: number | null; dueAt: string } {
  if (checks.some((c) => c.state === "gone")) return { month: null, dueAt: NEVER };
  const last = Math.max(0, ...checks.map((c) => c.month));
  const left = TREE_CHECKS.filter((m) => m > last);
  if (!left.length) return { month: null, dueAt: NEVER };
  const passed = left.filter((m) => Date.parse(addMonths(plantedAt, m)) <= now);
  const month = passed.length ? passed[passed.length - 1] : left[0];
  return { month, dueAt: addMonths(plantedAt, month) };
}
/** Share of checked trees that still live. Trees nobody has checked yet are counted apart, never as living. */
export function treeStats(trees: Pick<Tree, "checks">[]) {
  const checked = trees.filter((x) => x.checks.length);
  const living = checked.filter((x) => x.checks[x.checks.length - 1].state !== "gone").length;
  return { planted: trees.length, checked: checked.length, living, share: checked.length ? Math.round((living / checked.length) * 100) : null };
}

/* ───────────── what the screens get ───────────── */

const issueView = (x: Issue, me: UserProfile) => ({
  id: x.id, author: x.author, title: x.title, kind: x.kind, note: x.note, lat: x.lat, lng: x.lng, place: x.place, photoId: x.photoId, votes: x.votes.length,
  voted: x.votes.includes(me.id), mine: x.userId === me.id, status: x.status, missionId: x.missionId, createdAt: x.createdAt, fixedAt: x.fixedAt, canRemove: x.userId === me.id || isAdmin(me),
});
export type IssueView = ReturnType<typeof issueView>;
const treeView = (x: Tree, uid: string, now: number) => {
  const next = nextTreeCheck(x.plantedAt, x.checks, now);
  return {
    id: x.id, author: x.author, kind: x.kind, name: x.name, lat: x.lat, lng: x.lng, plantedAt: x.plantedAt, photoId: x.checks.length ? x.checks[x.checks.length - 1].photoId : x.photoId,
    mine: x.userId === uid, state: (x.checks.length ? x.checks[x.checks.length - 1].state : "new") as TreeState | "new", checks: x.checks.map((c) => ({ month: c.month, state: c.state, byName: c.byName, at: c.at })),
    dueAt: next.month ? next.dueAt : null, dueMonth: next.month, due: next.month !== null && Date.parse(next.dueAt) <= now,
  };
};
export type TreeView = ReturnType<typeof treeView>;

/* ───────────── the waiting list ───────────── */

const open = (m: Mission | undefined, now: number): m is Mission => Boolean(m && m.status === "published" && Date.parse(m.deadline) > now);
const queue = (rows: WaitRow[]) => rows.filter((r) => r.status === "waiting").sort((a, b) => a.at.localeCompare(b.at));

/** Gives free places to the people who have waited longest. Safe to call at any time, by anyone. */
export async function promote(store: Store, missionId: string, now = Date.now()) {
  let n = 0;
  for (; n < 50; n++) {
    const more = await store.run(async (tx) => {
      const m = await tx.get<Mission>("missions", missionId);
      if (!open(m, now) || m.participantsCount >= m.capacity) return false;
      const rows = queue(await tx.list<WaitRow>("waitlist", [["missionId", "==", missionId]]));
      if (!rows.length) return false;
      const w = rows[0];
      const pid = `${missionId}_${w.userId}`;
      const p = await tx.get<MissionParticipant>("participants", pid);
      const u = await tx.get<UserProfile>("users", w.userId);
      const org = await tx.get<Organization>("organizations", m.organizationId);
      // they joined another way, were declined, or left WORFIX: drop them and look at the next person
      if (!u || u.status !== "active" || p?.status === "accepted" || p?.status === "rejected") { tx.patch("waitlist", w.id, { status: "left" }); return true; }
      const at = new Date(now).toISOString();
      const fresh: MissionParticipant = { id: pid, missionId, userId: w.userId, joinedAt: at, status: "accepted", attendance: false, completionStatus: "joined", teamId: null, startedAt: null, startGps: null };
      tx.set("participants", pid, p ? { ...p, ...fresh } : fresh);
      tx.patch("missions", missionId, { participantsCount: m.participantsCount + 1 });
      tx.patch("waitlist", w.id, { status: "in" });
      tx.notify(w.userId, "mission", "n.waitIn", { title: m.title }, `/app/missions/${missionId}`);
      if (org) {
        tx.patch("organizations", org.id, { totalVolunteers: (org.totalVolunteers ?? 0) + 1 });
        tx.notify(org.ownerId, "mission", "n.newVolunteer", { name: u.fullName, title: m.title }, `/org/missions/${missionId}`);
      }
      return true;
    });
    if (!more) break;
  }
  return n;
}

/* ───────────── operations ───────────── */

type Op = (s: Store, me: UserProfile, a: Args, now: number) => Promise<unknown>;

export const OPS = {
  /* 1 · problems */
  "issues.list": async (s, me) => {
    const rows = await s.list<Issue>("issues", [["status", "in", ["open", "planned", "fixed"]]], 400);
    return rows.map((x) => issueView(x, me)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },
  "issues.get": async (s, me, a) => {
    const x = await s.get<Issue>("issues", id(a.id));
    return x && x.status !== "hidden" ? issueView(x, me) : null;
  },
  "issues.add": async (s, me, a, now) => {
    mustVolunteer(me);
    const title = str(a.title, 80), at = point(a), ph = photo(a);
    if (title.length < 5) throw new DomainError("validation", "cr.e.title");
    const kind = (ISSUE_KINDS as readonly string[]).includes(String(a.kind)) ? (a.kind as IssueKind) : "other";
    const mine = await s.list<Issue>("issues", [["userId", "==", me.id]]);
    if (mine.filter((x) => Date.parse(x.createdAt) > now - DAY).length >= ISSUES_PER_DAY) throw new DomainError("conflict", "cr.e.issueLimit");
    const iid = uuid(), pid = uuid(), t = new Date(now).toISOString();
    const row: Issue = {
      id: iid, userId: me.id, author: firstName(me), title, kind, note: str(a.note, 300), ...at, place: str(a.place, 120), province: me.province ?? "", district: me.district ?? "",
      photoId: pid, votes: [me.id], flags: [], status: "open", missionId: null, createdAt: t, readyAt: null, fixedAt: null,
    };
    await s.run(async (tx) => { tx.set("carePhotos", pid, { id: pid, ...ph, at: t }); tx.set("issues", iid, row); });
    return { id: iid };
  },
  "issues.vote": async (s, me, a, now) => {
    mustVolunteer(me);
    const iid = id(a.id);
    const ready = await s.run(async (tx) => {
      const x = await tx.get<Issue>("issues", iid);
      if (!x || x.status !== "open") throw new DomainError("invalid_state", "cr.e.issueClosed");
      if (x.userId === me.id) throw new DomainError("forbidden", "cr.e.ownVote");
      const votes = a.on === false ? x.votes.filter((v) => v !== me.id) : [...new Set([...x.votes, me.id])];
      const now5 = votes.length >= ISSUE_READY && !x.readyAt;
      tx.patch("issues", iid, { votes, ...(now5 ? { readyAt: new Date(now).toISOString() } : {}) });
      if (now5) tx.notify(x.userId, "mission", "n.issueReady", { title: x.title, n: votes.length }, `/app/issues?id=${iid}`);
      return now5 ? x : null;
    });
    if (ready) {
      const owners = (await s.list<UserProfile>("users", [["role", "==", "organization"]], 300)).filter((u) => u.status === "active" && u.organizationId && u.province === ready.province).slice(0, 30);
      const ok: UserProfile[] = [];
      for (const u of owners) if ((await s.get<Organization>("organizations", u.organizationId!))?.verificationStatus === "approved") ok.push(u);
      if (ok.length) await s.run(async (tx) => { for (const u of ok) tx.notify(u.id, "mission", "n.issueForOrg", { title: ready.title, n: ISSUE_READY }, `/org/issues?id=${iid}`); });
    }
    return { ok: true };
  },
  "issues.flag": async (s, me, a) => {
    const iid = id(a.id);
    await s.run(async (tx) => {
      const x = await tx.get<Issue>("issues", iid);
      if (!x || x.status === "hidden") return;
      const admins = await tx.list<UserProfile>("users", [["role", "in", ["admin", "super_admin"]]], 20);
      const flags = [...new Set([...x.flags, me.id])];
      const hide = flags.length >= ISSUE_FLAGS && x.status === "open";
      tx.patch("issues", iid, { flags, ...(hide ? { status: "hidden" } : {}) });
      if (hide) for (const u of admins) tx.notify(u.id, "system", "n.issueHidden", { title: x.title }, "/admin?tab=moderation&sub=issues");
    });
    return { ok: true };
  },
  /** Taken down by its author or an admin: the photo is deleted for good. */
  "issues.remove": async (s, me, a) => {
    const iid = id(a.id);
    await s.run(async (tx) => {
      const x = await tx.get<Issue>("issues", iid);
      if (!x) throw new DomainError("not_found", "e.notFound");
      if (x.userId !== me.id && !isAdmin(me)) throw new DomainError("forbidden", "e.forbidden");
      if (x.photoId) tx.remove("carePhotos", x.photoId);
      tx.remove("issues", iid);
    });
    return { ok: true };
  },
  "issues.fixed": async (s, me, a, now) => {
    const iid = id(a.id);
    await s.run(async (tx) => {
      const x = await tx.get<Issue>("issues", iid);
      if (!x || (x.status !== "open" && x.status !== "planned")) throw new DomainError("invalid_state", "cr.e.issueClosed");
      if (x.userId !== me.id && !isAdmin(me)) throw new DomainError("forbidden", "e.forbidden");
      tx.patch("issues", iid, { status: "fixed", fixedAt: new Date(now).toISOString() });
      for (const v of x.votes.filter((v) => v !== me.id).slice(0, 100)) tx.notify(v, "mission", "n.issueFixed", { title: x.title }, `/app/issues?id=${iid}`);
    });
    return { ok: true };
  },
  /** An organization published a mission made from this problem. */
  "issues.plan": async (s, me, a) => {
    const mid = id(a.missionId);
    await s.run(async (tx) => {
      const m = await tx.get<Mission>("missions", mid);
      if (!m?.issueId || me.role !== "organization" || m.organizationId !== me.organizationId) throw new DomainError("forbidden", "e.forbidden");
      const x = await tx.get<Issue>("issues", m.issueId);
      if (!x || x.status !== "open" || m.status !== "published") return;
      tx.patch("issues", x.id, { status: "planned", missionId: mid });
      for (const v of x.votes.slice(0, 200)) tx.notify(v, "mission", "n.issuePlanned", { title: x.title }, `/app/missions/${mid}`);
    });
    return { ok: true };
  },
  "issues.hidden": async (s, me) => {
    if (!isAdmin(me)) throw new DomainError("forbidden", "e.forbidden");
    return (await s.list<Issue>("issues", [["status", "==", "hidden"]], 100)).map((x) => issueView(x, me));
  },
  "issues.restore": async (s, me, a) => {
    if (!isAdmin(me)) throw new DomainError("forbidden", "e.forbidden");
    await s.run(async (tx) => { if (await tx.get<Issue>("issues", id(a.id))) tx.patch("issues", id(a.id), { status: "open", flags: [] }); });
    return { ok: true };
  },

  /* 2 · five-minute jobs */
  "micro.start": async (s, me, a, now) => {
    mustVolunteer(me);
    const def = MICRO.find((x) => x.id === (a.kind as MicroKind));
    if (!def) throw new DomainError("not_found", "e.notFound");
    const at = point(a), lang = (["uz", "ru", "en"].includes(String(a.lang)) ? a.lang : "uz") as Lang, i = { uz: 0, ru: 1, en: 2 }[lang];
    const accuracy = Math.min(5000, Math.max(0, Math.round(Number(a.accuracy) || 50)));
    const mine = (await s.list<Mission>("missions", [["ownerId", "==", me.id]], 400)).filter((m) => m.micro && m.microDay === localDay(now) && m.status === "published");
    const same = mine.find((m) => m.micro === def.id);
    if (same) return { id: same.id };
    if (mine.length >= MICRO_REWARD.perDay) throw new DomainError("conflict", "cr.e.microLimit");
    const mid = uuid(), t = new Date(now).toISOString();
    const m: Mission = {
      id: mid, organizationId: `agent_${me.id}`, title: def.title[i], description: def.body[i], category: def.category, difficulty: "easy", rewardXP: MICRO_REWARD.xp, rewardPoints: MICRO_REWARD.coins,
      location: me.mahalla || me.district || me.city || "", coordinates: at, date: t, deadline: new Date(now + DAY).toISOString(), duration: 5, capacity: 1, participantsCount: 1, status: "published",
      featured: false, requirements: "", safety: def.safety[i], equipment: "", impactMetrics: [], moderationNote: "", isDemo: false, createdAt: t, updatedAt: t, source: "agent", ownerId: me.id,
      radiusM: 300, checklist: def.steps[i].split("|"), micro: def.id, microDay: localDay(now),
    };
    const p: MissionParticipant = { id: `${mid}_${me.id}`, missionId: mid, userId: me.id, joinedAt: t, status: "accepted", attendance: false, completionStatus: "joined", teamId: null, startedAt: t, startGps: { ...at, accuracy } };
    await s.run(async (tx) => { tx.set("missions", mid, m); tx.set("participants", p.id, p); });
    return { id: mid };
  },
  "micro.today": async (s, me, _a, now) => {
    const mine = (await s.list<Mission>("missions", [["ownerId", "==", me.id]], 400)).filter((m) => m.micro && m.microDay === localDay(now) && m.status === "published");
    const done = new Set<string>();
    for (const m of mine) if (await s.get<Submission>("submissions", `${m.id}_${me.id}`)) done.add(m.id);
    return { items: mine.map((m) => ({ id: m.id, kind: m.micro as MicroKind, sent: done.has(m.id) })), left: Math.max(0, MICRO_REWARD.perDay - mine.length) };
  },

  /* 3 · trees */
  "trees.list": async (s, me, _a, now) => {
    const rows = await s.list<Tree>("trees", [], 600);
    return { stats: treeStats(rows), items: rows.map((x) => treeView(x, me.id, now)).sort((a, b) => Number(b.due) - Number(a.due) || b.plantedAt.localeCompare(a.plantedAt)) };
  },
  /** How many of my own trees wait for a check (the home page asks this instead of reading every tree). */
  "trees.state": async (s, me, _a, now) => ({ due: (await s.list<Tree>("trees", [["userId", "==", me.id]], 400)).filter((x) => x.dueAt <= new Date(now).toISOString() && x.dueMonth !== null).length }),
  "trees.add": async (s, me, a, now) => {
    mustVolunteer(me);
    const at = point(a), ph = photo(a), planted = Date.parse(String(a.plantedAt));
    if (!Number.isFinite(planted) || planted > now + DAY || planted < now - 3 * 365 * DAY) throw new DomainError("validation", "cr.e.plantedAt");
    const mine = await s.list<Tree>("trees", [["userId", "==", me.id]]);
    if (mine.filter((x) => Date.parse(x.createdAt) > now - DAY).length >= 20) throw new DomainError("conflict", "cr.e.treeLimit");
    if (mine.some((x) => distanceM(x, at) < 1.5)) throw new DomainError("conflict", "cr.e.treeSame");
    const tid = uuid(), pid = uuid(), t = new Date(now).toISOString(), plantedAt = new Date(Math.min(planted, now)).toISOString();
    const next = nextTreeCheck(plantedAt, [], now);
    const row: Tree = {
      id: tid, userId: me.id, author: firstName(me), kind: (TREE_KINDS as readonly string[]).includes(String(a.kind)) ? (a.kind as TreeKind) : "shade", name: str(a.name, 40), ...at, province: me.province ?? "",
      plantedAt, createdAt: t, photoId: pid, checks: [], dueAt: next.dueAt, dueMonth: next.month, reminded: null, missionId: null,
    };
    await s.run(async (tx) => { tx.set("carePhotos", pid, { id: pid, ...ph, at: t }); tx.set("trees", tid, row); });
    return { id: tid };
  },
  "trees.check": async (s, me, a, now) => {
    mustVolunteer(me);
    const tid = id(a.id), at = point(a), ph = photo(a);
    const state = (["alive", "weak", "gone"] as const).find((x) => x === a.state);
    if (!state) throw new DomainError("validation", "cr.e.state");
    const accuracy = Math.min(80, Math.max(0, Number(a.accuracy) || 0));
    return s.run(async (tx) => {
      const x = await tx.get<Tree>("trees", tid);
      if (!x) throw new DomainError("not_found", "e.notFound");
      const next = nextTreeCheck(x.plantedAt, x.checks, now);
      if (next.month === null || Date.parse(next.dueAt) > now) throw new DomainError("invalid_state", "cr.e.notDue");
      if (distanceM(x, at) > TREE_NEAR_M + accuracy) throw new DomainError("forbidden", "cr.e.treeFar");
      const u = (await tx.get<UserProfile>("users", me.id))!;
      const t = new Date(now).toISOString(), pid = uuid();
      const day = `${me.id}_${localDay(now)}`;
      const paid = (await tx.get<{ n: number }>("careDays", day))?.n ?? 0;
      const checks = [...x.checks, { month: next.month, state, by: me.id, byName: firstName(me), at: t, photoId: pid }];
      const after = nextTreeCheck(x.plantedAt, checks, now);
      // a tree registered only just now pays nothing, so nobody earns by adding old dates; five paid checks a day
      const coins = Date.parse(x.createdAt) < now - 20 * DAY && paid < 5 ? TREE_COINS : 0;
      tx.set("carePhotos", pid, { id: pid, ...ph, at: t });
      tx.patch("trees", tid, { checks, dueAt: after.dueAt, dueMonth: after.month });
      if (coins) { tx.patch("users", me.id, { points: u.points + coins }); tx.set("careDays", day, { n: paid + 1, at: t }); }
      if (x.userId !== me.id) tx.notify(x.userId, "mission", `n.tree.${state}`, { name: firstName(me), tree: x.name || "" }, `/app/trees?id=${tid}`);
      return { coins };
    });
  },
  "trees.remove": async (s, me, a) => {
    await s.run(async (tx) => {
      const x = await tx.get<Tree>("trees", id(a.id));
      if (!x) return;
      if (x.userId !== me.id && !isAdmin(me)) throw new DomainError("forbidden", "e.forbidden");
      for (const p of [x.photoId, ...x.checks.map((c) => c.photoId)]) tx.remove("carePhotos", p);
      tx.remove("trees", x.id);
    });
    return { ok: true };
  },

  /* 4 · the waiting list */
  "wait.state": async (s, me, a) => {
    const rows = queue(await s.list<WaitRow>("waitlist", [["missionId", "==", id(a.missionId)]]));
    const i = rows.findIndex((r) => r.userId === me.id);
    return { count: rows.length, position: i < 0 ? null : i + 1 };
  },
  "wait.join": async (s, me, a, now) => {
    mustVolunteer(me);
    const mid = id(a.missionId), wid = `${mid}_${me.id}`;
    await s.run(async (tx) => {
      const m = await tx.get<Mission>("missions", mid);
      if (!open(m, now) || m.source === "agent") throw new DomainError("invalid_state", "e.missionClosed");
      const p = await tx.get<MissionParticipant>("participants", wid);
      if (p?.status === "accepted") throw new DomainError("conflict", "e.alreadyJoined");
      if (p?.status === "rejected") throw new DomainError("forbidden", "e.declined");
      const old = await tx.get<WaitRow>("waitlist", wid);
      if (old?.status === "waiting") return;
      tx.set("waitlist", wid, { id: wid, missionId: mid, userId: me.id, at: new Date(now).toISOString(), status: "waiting" } satisfies WaitRow);
    });
    await promote(s, mid, now); // a place may have opened a second ago
    return { ok: true };
  },
  "wait.leave": async (s, me, a) => {
    const wid = `${id(a.missionId)}_${me.id}`;
    await s.run(async (tx) => { if ((await tx.get<WaitRow>("waitlist", wid))?.status === "waiting") tx.patch("waitlist", wid, { status: "left" }); });
    return { ok: true };
  },
  /** After somebody left (or was declined): the next person in line gets the place. */
  "wait.sweep": async (s, _me, a, now) => ({ promoted: await promote(s, id(a.missionId), now) }),

  /** The account is being deleted: their problems and photos go, their trees stay without a name. */
  "me.erase": async (s, me) => {
    const issues = await s.list<Issue>("issues", [["userId", "==", me.id]], 200), trees = await s.list<Tree>("trees", [["userId", "==", me.id]], 400);
    const waits = await s.list<WaitRow>("waitlist", [["userId", "==", me.id]], 200);
    await s.run(async (tx) => {
      for (const x of issues) { if (x.photoId) tx.remove("carePhotos", x.photoId); tx.remove("issues", x.id); }
      for (const x of trees) tx.patch("trees", x.id, { author: "" });
      for (const x of waits) tx.remove("waitlist", x.id);
    });
    return { ok: true };
  },
} satisfies Record<string, Op>;
export type CareOp = keyof typeof OPS;

export async function care(store: Store, uid: string, op: string, args: Args, now = Date.now()): Promise<unknown> {
  const fn = Object.prototype.hasOwnProperty.call(OPS, op) ? (OPS as Record<string, Op>)[op] : null;
  if (!fn) throw new DomainError("not_found", "e.notFound");
  return fn(store, await person(store, uid), args, now);
}

/* ───────────── every 30 minutes (server cron) ───────────── */

export async function careTick(s: Store, now = Date.now()) {
  const out = { trees: 0, promoted: 0, microClosed: 0, fixed: 0, reopened: 0 };
  // a tree is due for its check: one reminder to the person who planted it
  for (const x of await s.list<Tree>("trees", [["dueAt", "<=", new Date(now).toISOString()]], 300)) {
    if (x.reminded === x.dueAt) continue;
    await s.run(async (tx) => { tx.patch("trees", x.id, { reminded: x.dueAt }); tx.notify(x.userId, "mission", "n.treeDue", { n: x.dueMonth ?? 1, tree: x.name || "" }, `/app/trees?id=${x.id}`); });
    out.trees++;
  }
  // places that opened while nobody's app was running (an edited capacity, a deleted account)
  const waiting = await s.list<WaitRow>("waitlist", [["status", "==", "waiting"]], 500);
  for (const mid of new Set(waiting.map((w) => w.missionId))) {
    const m = await s.get<Mission>("missions", mid);
    if (open(m, now)) out.promoted += await promote(s, mid, now);
    else await s.run(async (tx) => { for (const w of waiting.filter((w) => w.missionId === mid)) tx.patch("waitlist", w.id, { status: "left" }); });
  }
  // five-minute jobs nobody finished close after two days
  const days = [2, 3, 4].map((d) => localDay(now - d * DAY));
  for (const m of await s.list<Mission>("missions", [["microDay", "in", days]], 400)) {
    if (m.status !== "published" || (await s.get<Submission>("submissions", `${m.id}_${m.ownerId}`))) continue;
    await s.run(async (tx) => { tx.patch("missions", m.id, { status: "cancelled", participantsCount: 0 }); tx.patch("participants", `${m.id}_${m.ownerId}`, { status: "withdrawn" }); });
    out.microClosed++;
  }
  // a planned problem follows its mission: done → fixed, cancelled or gone → open again
  for (const x of await s.list<Issue>("issues", [["status", "==", "planned"]], 300)) {
    const m = x.missionId ? await s.get<Mission>("missions", x.missionId) : undefined;
    if (m?.status === "published") continue;
    const done = m?.status === "closed" && (await s.list<Submission>("submissions", [["missionId", "==", m.id]], 100)).some((q) => q.verificationStatus === "approved");
    if (m?.status === "closed" && !done && Date.parse(m.updatedAt) > now - 7 * DAY) continue; // the organization is still reviewing
    await s.run(async (tx) => {
      tx.patch("issues", x.id, done ? { status: "fixed", fixedAt: new Date(now).toISOString() } : { status: "open", missionId: null });
      if (done) for (const v of x.votes.slice(0, 200)) tx.notify(v, "mission", "n.issueFixed", { title: x.title }, `/app/issues?id=${x.id}`);
    });
    if (done) out.fixed++; else out.reopened++;
  }
  return out;
}
