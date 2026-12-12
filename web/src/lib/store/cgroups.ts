/**
 * v15: chat groups — separate from the territory "jamoa". Many per person, a unique @handle, public or private,
 * owner / admin / member, announcement channels, polls, a pinned message, a "Saved messages" room.
 * Talks to Firestore directly (small live queries); the rules in firestore.rules decide what is allowed.
 */
"use client";
import { useEffect, useMemo, useState } from "react";
import * as cloud from "./cloud";
import { getDB } from "./db";

export type RoomKind = "group" | "channel" | "saved";
export interface Room {
  id: string; name: string; handle: string; description: string; kind: RoomKind; visibility: "public" | "private";
  ownerId: string; admins: string[]; members: string[]; color: string; createdAt: number;
  pinned: { id: string; text: string } | null; last?: { text: string; from: string; at: number } | null;
}
export interface PollOption { t: string; votes: string[] }
export interface RoomMessage {
  id: string; gid: string; from: string; text: string; kind: "text" | "poll" | "system" | "voice"; audio?: { data: string; dur: number } | null; createdAt: number;
  replyTo: { id: string; from: string; text: string } | null; reactions: Record<string, string[]>; readBy: string[];
  editedAt?: number | null; deletedAt?: number | null; poll?: { question: string; options: PollOption[]; multi: boolean } | null;
}
export interface JoinRequest { id: string; gid: string; userId: string; status: "pending" | "approved" | "rejected" | "cancelled"; at: number }

export const ROOM_MAX = 200;
export const HANDLE_RE = /^[a-z0-9_]{4,32}$/;
export const ROOM_COLORS = ["#086B2E", "#2E7D32", "#00796B", "#1565C0", "#6A1B9A", "#AD1457", "#EF6C00", "#455A64"];
export const roomLink = (handle: string) => `https://worfix.site/g/${handle}`;
const uid = () => cloud.currentUid();
const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID().replace(/-/g, "").slice(0, 20) : Math.random().toString(36).slice(2, 12) + Date.now().toString(36));

const fromDoc = (r: Partial<Room> & { id: string }): Room => ({
  id: r.id, name: r.name ?? "", handle: r.handle ?? "", description: r.description ?? "", kind: (r.kind as RoomKind) ?? "group",
  visibility: r.visibility ?? "private", ownerId: r.ownerId ?? "", admins: r.admins ?? [], members: r.members ?? [], color: r.color ?? ROOM_COLORS[0],
  createdAt: r.createdAt ?? 0, pinned: r.pinned ?? null, last: r.last ?? null,
});

/** My rooms, live. `null` while loading, `denied` if the rules are not published yet. */
export function useMyRooms(): { rooms: Room[] | null; denied: boolean } {
  const me = cloud.currentUid();
  const [rooms, setRooms] = useState<Room[] | null>(null);
  const [denied, setDenied] = useState(false);
  useEffect(() => {
    if (!me) { setRooms([]); return; }
    return cloud.watchQuery<Room>("chatGroups", "members", "array-contains", me, (r) => { if (r === null) { setDenied(true); setRooms([]); } else setRooms(r.map(fromDoc).sort((a, b) => b.createdAt - a.createdAt)); });
  }, [me]);
  return { rooms, denied };
}

export function useRoom(id: string | null): { room: Room | null | undefined } {
  const [room, setRoom] = useState<Room | null | undefined>(undefined);
  useEffect(() => {
    if (!id) return;
    return cloud.watchDoc<Room>("chatGroups", id, (d) => setRoom(d ? fromDoc({ ...d, id }) : null));
  }, [id]);
  return { room: id ? room : undefined };
}

export function useRoomMessages(gid: string | null): RoomMessage[] | null {
  const [rows, setRows] = useState<RoomMessage[] | null>(null);
  useEffect(() => {
    if (!gid) return;
    setRows(null);
    return cloud.watchQuery<RoomMessage>("chatGroupMessages", "gid", "==", gid, (r) => setRows((r ?? []).sort((a, b) => a.createdAt - b.createdAt)));
  }, [gid]);
  return rows;
}

/** Join requests for a private room (admins only; for others the rules just deny it). */
export function useJoinRequests(gid: string | null, enabled: boolean): JoinRequest[] {
  const [rows, setRows] = useState<JoinRequest[]>([]);
  useEffect(() => {
    if (!gid || !enabled) return;
    return cloud.watchQuery<JoinRequest>("chatJoins", "gid", "==", gid, (r) => setRows((r ?? []).filter((x) => x.status === "pending")));
  }, [gid, enabled]);
  return rows;
}

/** Names and avatars come from the people already loaded in the app; unknown people show as "—". */
export function usePeople(): (id: string) => { name: string; avatar: string | null } {
  const [v, setV] = useState(0);
  useEffect(() => { const t = setInterval(() => setV((x) => x + 1), 4000); return () => clearInterval(t); }, []);
  return useMemo(() => {
    const map = new Map(getDB().users.map((u) => [u.id, u]));
    return (id: string) => { const u = map.get(id); return { name: u?.fullName ?? "—", avatar: u?.avatar ?? null }; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v]);
}

/** Per-device "seen" and "muted" marks for rooms (no server round trip, no extra rules). */
const SEEN = "cg-seen:", MUTE = "cg-mute:";
const lsGet = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k: string, v: string | null) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); window.dispatchEvent(new Event("cg-marks")); } catch { /* private mode */ } };
export const seenAt = (gid: string) => Number(lsGet(SEEN + gid) ?? 0);
export const markSeen = (gid: string) => lsSet(SEEN + gid, String(Date.now()));
export const isMuted = (gid: string) => lsGet(MUTE + gid) === "1";
export const setMuted = (gid: string, on: boolean) => lsSet(MUTE + gid, on ? "1" : null);
export function useMarks(): number {
  const [v, setV] = useState(0);
  useEffect(() => { const f = () => setV((x) => x + 1); window.addEventListener("cg-marks", f); return () => window.removeEventListener("cg-marks", f); }, []);
  return v;
}
export const roomUnread = (r: Room, me: string) => !!r.last && r.last.from !== me && r.last.at > seenAt(r.id) && !isMuted(r.id);
const touchLast = (r: Room, text: string) => {
  const me = uid();
  if (me) void cloud.mergeDoc("chatGroups", r.id, { last: { text: text.slice(0, 80), from: me, at: Date.now() } }).catch(() => undefined);
};

const clean = (s: string, n: number) => s.replace(/\s+/g, " ").trim().slice(0, n);

export const cg = {
  /** Creates a room; the @handle is reserved in the same write (the rules refuse a taken one). */
  async create(input: { name: string; handle: string; description: string; kind: RoomKind; visibility: "public" | "private" }): Promise<string> {
    const me = uid();
    if (!me) throw new Error("e.signIn");
    const id = newId();
    const handle = input.kind === "saved" ? "" : input.handle.toLowerCase().replace(/^@/, "");
    if (handle && !HANDLE_RE.test(handle)) throw new Error("cg.badHandle");
    if (handle && (await cloud.fetchDoc("chatHandles", handle))) throw new Error("cg.handleTaken");
    const room = { name: clean(input.name, 60), handle, description: clean(input.description, 300), kind: input.kind, visibility: input.visibility, ownerId: me, admins: [me], members: [me], color: ROOM_COLORS[Math.floor(Math.random() * ROOM_COLORS.length)], createdAt: Date.now(), pinned: null };
    const ops: { path: [string, string]; data: object }[] = [{ path: ["chatGroups", id], data: room }];
    if (handle) ops.push({ path: ["chatHandles", handle], data: { gid: id, ownerId: me } });
    try { await cloud.writeMany(ops); } catch { throw new Error(handle ? "cg.handleTaken" : "e.generic"); }
    return id;
  },
  async findByHandle(handle: string): Promise<Room | null> {
    const h = handle.toLowerCase().replace(/^@/, "");
    const link = await cloud.fetchDoc<{ gid: string }>("chatHandles", h);
    if (!link) return null;
    const r = await cloud.fetchDoc<Room>("chatGroups", link.gid);
    return r ? fromDoc({ ...r, id: link.gid }) : null;
  },
  async join(r: Room) {
    const me = uid();
    if (!me) return;
    if (r.members.length >= ROOM_MAX) throw new Error("e.groupFull");
    await cloud.mergeDoc("chatGroups", r.id, { members: [...r.members, me] });
  },
  async requestJoin(r: Room) {
    const me = uid();
    if (!me) return;
    await cloud.writeMany([{ path: ["chatJoins", `${r.id}_${me}`], data: { id: `${r.id}_${me}`, gid: r.id, userId: me, status: "pending", at: Date.now() } }]);
  },
  async decide(r: Room, req: JoinRequest, ok: boolean) {
    const ops: { path: [string, string]; data: object; merge?: boolean }[] = [{ path: ["chatJoins", req.id], data: { status: ok ? "approved" : "rejected" }, merge: true }];
    if (ok && !r.members.includes(req.userId)) {
      if (r.members.length >= ROOM_MAX) throw new Error("e.groupFull");
      ops.push({ path: ["chatGroups", r.id], data: { members: [...r.members, req.userId] }, merge: true });
    }
    await cloud.writeMany(ops);
  },
  async leave(r: Room) {
    const me = uid();
    if (!me) return;
    await cloud.mergeDoc("chatGroups", r.id, { members: r.members.filter((x) => x !== me), admins: r.admins.filter((x) => x !== me) });
  },
  async remove(r: Room, userId: string) {
    if (userId === r.ownerId) return;
    await cloud.mergeDoc("chatGroups", r.id, { members: r.members.filter((x) => x !== userId), admins: r.admins.filter((x) => x !== userId) });
  },
  async setAdmin(r: Room, userId: string, on: boolean) {
    const admins = on ? [...new Set([...r.admins, userId])] : r.admins.filter((x) => x !== userId || x === r.ownerId);
    await cloud.mergeDoc("chatGroups", r.id, { admins });
  },
  async update(r: Room, patch: Partial<Pick<Room, "name" | "description" | "visibility">>) {
    const data: Record<string, unknown> = {};
    if (patch.name !== undefined) data.name = clean(patch.name, 60);
    if (patch.description !== undefined) data.description = clean(patch.description, 300);
    if (patch.visibility) data.visibility = patch.visibility;
    await cloud.mergeDoc("chatGroups", r.id, data);
  },
  async pin(r: Room, m: RoomMessage | null) {
    await cloud.mergeDoc("chatGroups", r.id, { pinned: m ? { id: m.id, text: m.text.slice(0, 200) } : null });
  },
  async send(r: Room, text: string, replyTo: RoomMessage | null = null) {
    const me = uid();
    const t = text.trim().slice(0, 2200);
    if (!me || !t) return;
    const id = newId();
    await cloud.writeMany([{ path: ["chatGroupMessages", id], data: { id, gid: r.id, from: me, text: t, kind: "text", createdAt: Date.now(), replyTo: replyTo ? { id: replyTo.id, from: replyTo.from, text: replyTo.text.slice(0, 120) } : null, reactions: {}, readBy: [me], editedAt: null, deletedAt: null, poll: null } }]);
    touchLast(r, t);
  },
  async sendVoice(r: Room, audio: { data: string; dur: number }) {
    const me = uid();
    if (!me || audio.data.length > 420_000) return;
    const id = newId();
    await cloud.writeMany([{ path: ["chatGroupMessages", id], data: { id, gid: r.id, from: me, text: "🎤", kind: "voice", audio, createdAt: Date.now(), replyTo: null, reactions: {}, readBy: [me], editedAt: null, deletedAt: null, poll: null } }]);
    touchLast(r, "🎤");
  },
  async addMembers(r: Room, ids: string[]) {
    const next = [...new Set([...r.members, ...ids])];
    if (next.length > ROOM_MAX) throw new Error("e.groupFull");
    await cloud.mergeDoc("chatGroups", r.id, { members: next });
  },
  async sendPoll(r: Room, question: string, options: string[], multi: boolean) {
    const me = uid();
    const opts = options.map((o) => clean(o, 80)).filter(Boolean).slice(0, 8);
    if (!me || !clean(question, 200) || opts.length < 2) throw new Error("cg.pollNeeds");
    const id = newId();
    await cloud.writeMany([{ path: ["chatGroupMessages", id], data: { id, gid: r.id, from: me, text: clean(question, 200), kind: "poll", createdAt: Date.now(), replyTo: null, reactions: {}, readBy: [me], editedAt: null, deletedAt: null, poll: { question: clean(question, 200), options: opts.map((t) => ({ t, votes: [] })), multi } } }]);
    touchLast(r, `📊 ${clean(question, 60)}`);
  },
  async vote(m: RoomMessage, index: number) {
    const me = uid();
    if (!me || !m.poll) return;
    const options = m.poll.options.map((o, i) => {
      const has = o.votes.includes(me);
      if (i === index) return { ...o, votes: has ? o.votes.filter((x) => x !== me) : [...o.votes, me] };
      return m.poll!.multi ? o : { ...o, votes: o.votes.filter((x) => x !== me) };
    });
    await cloud.mergeDoc("chatGroupMessages", m.id, { poll: { ...m.poll, options } });
  },
  async react(m: RoomMessage, emoji: string) {
    const me = uid();
    if (!me) return;
    const r: Record<string, string[]> = {};
    let had = false;
    for (const [e, ids] of Object.entries(m.reactions ?? {})) {
      if (e === emoji && ids.includes(me)) had = true;
      const rest = ids.filter((x) => x !== me);
      if (rest.length) r[e] = rest;
    }
    if (!had) r[emoji] = [...(r[emoji] ?? []), me];
    await cloud.mergeDoc("chatGroupMessages", m.id, { reactions: r });
  },
  async markRead(rows: RoomMessage[]) {
    const me = uid();
    if (!me) return;
    for (const m of rows.filter((x) => !x.readBy.includes(me)).slice(-20)) void cloud.mergeDoc("chatGroupMessages", m.id, { readBy: [...m.readBy, me] }).catch(() => undefined);
  },
  async edit(m: RoomMessage, text: string) { await cloud.mergeDoc("chatGroupMessages", m.id, { text: text.trim().slice(0, 2200), editedAt: Date.now() }); },
  async del(m: RoomMessage) { await cloud.mergeDoc("chatGroupMessages", m.id, { deletedAt: Date.now() }); },
  /** The "Saved messages" room: only me, created on first use. */
  async ensureSaved(rooms: Room[]): Promise<string> {
    const have = rooms.find((r) => r.kind === "saved");
    if (have) return have.id;
    return cg.create({ name: "Saqlangan xabarlar", handle: "", description: "", kind: "saved", visibility: "private" });
  },
};
