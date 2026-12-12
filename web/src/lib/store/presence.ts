/**
 * v15: online / last seen / "is typing". One tiny document per person in `presence/{uid}`.
 * Every call is best effort: if the rules are not published yet, nothing breaks and the labels just stay hidden.
 */
"use client";
import { useEffect, useRef, useState } from "react";
import * as cloud from "./cloud";

export type Presence = { uid: string; lastSeen?: number; typingTo?: string | null; typingAt?: number; hideSeen?: boolean };

const ONLINE_MS = 90_000;
const TYPING_MS = 5_000;
const HB_MS = 60_000;

let started = false;
let hide = false;
let denied = false;

const write = (data: Partial<Presence>) => {
  const me = cloud.currentUid();
  if (!me || denied) return;
  void cloud.mergeDoc("presence", me, { uid: me, ...data }).catch(() => { denied = true; });
};

/** Starts the 60-second heartbeat while the app is visible. Safe to call many times. */
export function startPresence(hideSeen: boolean): void {
  hide = hideSeen;
  if (started || typeof document === "undefined") return;
  started = true;
  const beat = () => { if (document.visibilityState === "visible") write({ lastSeen: Date.now(), hideSeen: hide }); };
  beat();
  setInterval(beat, HB_MS);
  document.addEventListener("visibilitychange", beat);
}
export function setHideSeen(v: boolean): void { hide = v; write({ lastSeen: Date.now(), hideSeen: v }); }

let lastTyping = 0;
/** Call on each keystroke; writes at most every 3 seconds. `chatId` is a user id (direct chat) or a group id. */
export function sendTyping(chatId: string | null): void {
  const now = Date.now();
  if (chatId && now - lastTyping < 3000) return;
  lastTyping = chatId ? now : 0;
  write({ typingTo: chatId, typingAt: now });
}

export const isOnline = (p: Presence | null | undefined) => Boolean(p && !p.hideSeen && p.lastSeen && Date.now() - p.lastSeen < ONLINE_MS);

/** Presence of one person (direct chat header). */
export function usePresence(uid: string | null): Presence | null {
  const [p, setP] = useState<Presence | null>(null);
  const [, tick] = useState(0);
  useEffect(() => {
    if (!uid) return;
    const off = cloud.watchDoc<Presence>("presence", uid, setP);
    const t = setInterval(() => tick((n) => n + 1), 30_000);
    return () => { off(); clearInterval(t); };
  }, [uid]);
  return uid ? p : null;
}

/** Ids of people typing to me / in this group right now. `to` is my id (direct, they type to me) or the group id. */
export function useTyping(to: string | null, me: string | null): string[] {
  const [rows, setRows] = useState<Presence[]>([]);
  const [, tick] = useState(0);
  const ref = useRef(0);
  useEffect(() => {
    if (!to) return;
    const off = cloud.watchWhere<Presence>("presence", "typingTo", to, setRows);
    const t = setInterval(() => { ref.current++; tick((n) => n + 1); }, 2000);
    return () => { off(); clearInterval(t); };
  }, [to]);
  const now = Date.now();
  return rows.filter((r) => r.uid !== me && r.typingAt && now - r.typingAt < TYPING_MS).map((r) => r.uid);
}
