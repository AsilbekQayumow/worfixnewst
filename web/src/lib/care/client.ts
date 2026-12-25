"use client";
/** v20 · how the app reaches lib/care/core.ts: through the server when live, over the local database in the demo. */
import { DomainError } from "../domain/permissions";
import type { Mission, MissionParticipant, Notification } from "../domain/types";
import * as cloud from "../store/cloud";
import { commit, FIREBASE, getDB, nowIso, ready, SESSION_KEY, uid, type DB } from "../store/db";
import { care, nextTreeCheck, type CareOp, type CarePhoto, type Issue, type IssueView, type Store, type Tree, type TreeView, type Where } from "./core";
import type { MicroKind } from "./micro";

type Row = { id: string } & Record<string, unknown>;
const rows = (db: DB, col: string) => ((db as unknown as Record<string, Row[] | undefined>)[col] ?? []);
const hit = (r: Row, [f, op, v]: Where) => (op === "==" ? r[f] === v : op === "in" ? (v as unknown[]).includes(r[f]) : String(r[f] ?? "\uffff") <= String(v));
const reader = {
  get: async <T,>(col: string, id: string) => { const x = rows(getDB(), col).find((r) => r.id === id); return x ? (structuredClone(x) as unknown as T) : undefined; },
  list: async <T,>(col: string, where: Where[], max = Infinity) => structuredClone(rows(getDB(), col).filter((r) => where.every((w) => hit(r, w))).slice(0, max)) as unknown as T[],
};
const local: Store = {
  ...reader,
  async run(fn) {
    const writes: ((db: Record<string, Row[]>) => void)[] = [];
    const table = (db: Record<string, Row[]>, col: string) => (db[col] ??= []);
    const out = await fn({
      ...reader,
      set: (col, id, data) => writes.push((db) => { const t = table(db, col), i = t.findIndex((r) => r.id === id), row = { ...structuredClone(data), id } as Row; if (i < 0) t.push(row); else t[i] = row; }),
      patch: (col, id, data) => writes.push((db) => { const r = table(db, col).find((x) => x.id === id); if (r) Object.assign(r, structuredClone(data)); }),
      remove: (col, id) => writes.push((db) => { db[col] = table(db, col).filter((r) => r.id !== id); }),
      notify: (userId, type, key, values, link) => writes.push((db) => { table(db, "notifications").unshift({ id: uid(), userId, type, title: key, message: JSON.stringify(values), link, read: false, createdAt: nowIso() } satisfies Notification as unknown as Row); }),
    });
    if (writes.length) await commit((db) => writes.forEach((w) => w(db as unknown as Record<string, Row[]>)));
    return out;
  },
};

/** Sample problems and trees for the demo, near the demo user. */
function seedDemo() {
  const db = getDB();
  if (db.issues || !db.users.length) return;
  const [vol, org] = db.users, others = db.users.filter((u) => u.role === "volunteer" && u.id !== vol.id);
  const ago = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString();
  const issue = (title: string, kind: Issue["kind"], lat: number, lng: number, place: string, d: number, votes: string[], over: Partial<Issue> = {}): Issue => ({
    id: uid(), userId: others[0]?.id ?? org.id, author: (others[0]?.fullName ?? "Timur").split(" ")[0], title, kind, note: "", lat, lng, place, province: vol.province, district: vol.district ?? "", photoId: null, votes, flags: [],
    status: "open", missionId: null, createdAt: ago(d), readyAt: null, fixedAt: null, ...over,
  });
  const ids = others.map((u) => u.id);
  const due = (d: number, checks: Tree["checks"]) => { const n = nextTreeCheck(ago(d), checks, Date.now()); return { dueAt: n.dueAt, dueMonth: n.month }; };
  const tree = (name: string, kind: Tree["kind"], lat: number, lng: number, d: number, mine: boolean, checks: Tree["checks"] = []): Tree => ({
    id: uid(), userId: mine ? vol.id : ids[0] ?? org.id, author: mine ? vol.fullName.split(" ")[0] : "Timur", kind, name, lat, lng, province: vol.province, plantedAt: ago(d), createdAt: ago(d), photoId: "", checks, ...due(d, checks), reminded: null, missionId: null,
  });
  const chk = (month: number, state: Tree["checks"][0]["state"], d: number) => ({ month, state, by: ids[0] ?? org.id, byName: "Malika", at: ago(d), photoId: "" });
  void commit((x) => {
    x.issues = [
      issue("Bekat yonida chiqindi uyilib qolgan", "trash", 39.6502, 66.9731, "Siyob bozori bekati", 1, [...ids.slice(0, 3), "d1"], { note: "Bir haftadan beri olib ketilmayapti. Shamolda yo‘lga uchib chiqyapti." }),
      issue("Bolalar maydonchasidagi arg‘imchoq singan", "play", 39.6446, 66.9668, "Bog‘ishamol, 12-uy hovlisi", 3, ids.slice(0, 2)),
      issue("Ko‘chatlar suvsiz qurib qolyapti", "green", 39.6521, 66.9649, "Universitet xiyoboni", 6, [...ids.slice(0, 2), vol.id, "d1", "d2", "d3"], { status: "fixed", fixedAt: ago(1) }),
    ];
    x.trees = [
      tree("Chinor", "shade", 39.6486, 66.9705, 34, true),
      tree("O‘rik", "fruit", 39.6462, 66.9741, 100, false, [chk(1, "alive", 68)]),
      tree("Archa", "conifer", 39.6533, 66.9688, 60, false, [chk(1, "gone", 28)]),
      tree("Tut", "fruit", 39.6441, 66.9695, 12, true),
    ];
  });
}

const fresh = new Map<string, { at: number; p: Promise<unknown> }>();
const READ = /\.(list|get|state|today|hidden)$/;
/** Runs one operation. Reads are remembered for two minutes, because screens ask again whenever the store changes. */
export function careCall<T = unknown>(op: CareOp, args: Record<string, unknown> = {}): Promise<T> {
  const key = `${FIREBASE ? cloud.currentUid() : ""}|${op}|${READ.test(op) ? JSON.stringify(args) : ""}`;
  if (READ.test(op)) { const c = fresh.get(key); if (c && Date.now() - c.at < 120_000) return c.p as Promise<T>; }
  const p = go(op, args);
  if (READ.test(op)) { fresh.set(key, { at: Date.now(), p }); p.catch(() => fresh.delete(key)); }
  else p.then(() => fresh.clear(), () => fresh.clear());
  return p as Promise<T>;
}
async function go(op: CareOp, args: Record<string, unknown>): Promise<unknown> {
  await ready();
  if (!FIREBASE) {
    seedDemo();
    let me = "";
    try { const s = localStorage.getItem(SESSION_KEY) ?? sessionStorage.getItem(SESSION_KEY) ?? ""; me = s.startsWith("{") ? ((JSON.parse(s) as { userId?: string }).userId ?? "") : s.replace(/^"|"$/g, ""); } catch { /* signed out */ }
    if (!me) throw new DomainError("not_found", "e.signIn");
    return care(local, me, op, args);
  }
  const res = await cloud.callFunction("care", { op, args }).catch(() => null);
  if (!res) throw new Error("e.network");
  const body = (await res.json().catch(() => ({}))) as { data?: unknown; error?: string };
  if (!res.ok) throw new Error(body.error ?? "e.generic");
  return body.data;
}

export const careApi = {
  issues: () => careCall<IssueView[]>("issues.list"),
  hidden: () => careCall<IssueView[]>("issues.hidden"),
  issue: (id: string) => careCall<IssueView | null>("issues.get", { id }),
  trees: () => careCall<{ stats: { planted: number; checked: number; living: number; share: number | null }; items: TreeView[] }>("trees.list"),
  treesDue: () => careCall<{ due: number }>("trees.state"),
  microToday: () => careCall<{ items: { id: string; kind: MicroKind; sent: boolean }[]; left: number }>("micro.today"),
  wait: (missionId: string) => careCall<{ count: number; position: number | null }>("wait.state", { missionId }),
  /** The mission comes from the server; the screen opens once this phone has it too. */
  async startMicro(kind: MicroKind, at: { lat: number; lng: number; accuracy: number }, lang: string) {
    const { id } = await careCall<{ id: string }>("micro.start", { kind, lat: at.lat, lng: at.lng, accuracy: at.accuracy, lang });
    const here = () => (getDB().missions as Mission[]).some((m) => m.id === id) && (getDB().participants as MissionParticipant[]).some((p) => p.missionId === id);
    for (let i = 0; i < 40 && !here(); i++) await new Promise((r) => setTimeout(r, 150));
    return id;
  },
};

export function carePhoto(id: string | null, small = false): string | null {
  if (!id) return null;
  if (FIREBASE) return `/.netlify/functions/care-photo?id=${id}${small ? "&s=1" : ""}`;
  const p = rows(getDB(), "carePhotos").find((r) => r.id === id) as unknown as CarePhoto | undefined;
  return p ? (small ? p.thumb : p.full) : null;
}

/** A photo for a problem or a tree: a clear one and a small one for lists. Drawing it again also drops the hidden GPS data. */
export async function carePhotoFrom(file: File): Promise<{ full: string; thumb: string }> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error("cr.e.photo");
  if (file.size > 25_000_000) throw new Error("cr.e.photoBig");
  const bmp = await createImageBitmap(file).catch(() => { throw new Error("cr.e.photo"); });
  const draw = (edge: number, q: number, max: number) => {
    const k = Math.min(1, edge / Math.max(bmp.width, bmp.height)), c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
    const g = c.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
    let out = c.toDataURL("image/jpeg", q);
    while (out.length > max && q > 0.3) { q -= 0.1; out = c.toDataURL("image/jpeg", q); }
    return out;
  };
  const r = { full: draw(FIREBASE ? 1000 : 700, 0.68, 330_000), thumb: draw(420, 0.6, 58_000) };
  bmp.close();
  return r;
}
