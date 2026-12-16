"use client";
/**
 * FIREBASE MODE — Firebase Auth + Cloud Firestore (same project, same collections as before).
 *
 * Active when NEXT_PUBLIC_FIREBASE_* is set; otherwise the browser-local demo store is used.
 * The in-memory database (db.ts) is kept live with onSnapshot listeners and every commit() writes only the
 * documents it changed, in atomic batches. firestore.rules guards roles, rewards and approvals.
 */
import { getApps, initializeApp } from "firebase/app";
import {
  connectAuthEmulator, createUserWithEmailAndPassword, deleteUser, EmailAuthProvider, getAuth, onAuthStateChanged, reauthenticateWithCredential,
  GoogleAuthProvider, sendEmailVerification, sendPasswordResetEmail, signInWithCustomToken, signInWithEmailAndPassword, signInWithPopup, signOut,
  updatePassword, type Auth, type User,
} from "firebase/auth";
import { collection, connectFirestoreEmulator, doc, getDocFromServer, getFirestore, initializeFirestore, onSnapshot, persistentLocalCache, persistentMultipleTabManager, query, waitForPendingWrites, limit as fsLimit, where, writeBatch, type Firestore, type Query, type Unsubscribe } from "firebase/firestore";
import { clearWaiting } from "./outbox";

const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

import { gameDay, gameWeek } from "../game/core";

export const FIREBASE_ENABLED = Boolean(config.apiKey && config.projectId && config.appId);

/** Readable while signed out: what the public website shows. */
const PUBLIC = ["missions", "organizations", "certificates", "shopItems", "challenges", "battles", "heat", "places"] as const;
const PRIVATE = [
  "users", "participants", "submissions", "records", "notifications", "audits", "friendships", "cheers", "orders", "messages", "announcements",
  "news", "groups", "groupJoins", "helpSignals", "promoCodes", "territories", "territoryCaptures", "groupRequests",
  // v6
  "reports", "challengeProgress", "ratings", "orgFollows", "diaryNotes", "reminderLog",
  // v7
  "play", "duels", "placeRequests",
  // v10
  "flags", "flagLikes", "feed", "walks",
] as const;
/** v3: read per group the signed-in user belongs to (see followGroups). */
const PER_GROUP = ["groupMessages", "groupCodes"] as const;
/** v13: what the first screens need (the app waits for these only). */
const FIRST = new Set<string>(["missions", "organizations", "users", "participants", "submissions", "notifications", "play", "groups", "friendships"]);
export const SYNCED = [...PUBLIC, ...PRIVATE, ...PER_GROUP] as const;
export type SyncedName = (typeof SYNCED)[number];
type Doc = { id: string };
export type Snapshot = Record<SyncedName, Doc[]>;

let auth: Auth;
let fs: Firestore;
function init() {
  if (!auth) {
    const app = getApps()[0] ?? initializeApp(config);
    auth = getAuth(app);
    // v6 (offline): seen data and queued writes survive a reload, in IndexedDB, shared across tabs
    try { fs = initializeFirestore(app, { experimentalAutoDetectLongPolling: true, localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) }); }
    catch { fs = getFirestore(app); }
    if (typeof window !== "undefined") {
      const settle = () => { void settlePending(); };
      window.addEventListener("online", settle);
      settle();
    }
    // Local testing only: NEXT_PUBLIC_FIREBASE_EMULATOR=127.0.0.1 points the app at the Firebase emulators.
    const emu = process.env.NEXT_PUBLIC_FIREBASE_EMULATOR;
    if (emu && (process.env.NODE_ENV !== "production" || process.env.NEXT_PUBLIC_ALLOW_EMULATOR === "1")) {
      connectAuthEmulator(auth, `http://${emu}:9099`, { disableWarnings: true });
      connectFirestoreEmulator(fs, emu, 8085);
    }
  }
}

let started: Promise<void> | null = null;
let authUser: User | null = null;
let privateUnsubs: Unsubscribe[] = [];
let privateReady: Promise<void> = Promise.resolve();
let handlers: { onData: (name: SyncedName, docs: Doc[]) => void; onError: (message: string) => void };

/**
 * The query for a collection. Some collections are read whole by admins and filtered for everyone else:
 * the whole-collection query is tried first and, when the rules deny it, the filtered one is used.
 */
function refsFor(name: SyncedName, uid?: string): Query[] {
  const c = collection(fs, name);
  // v7: only this week's and last week's battles, today's heat map
  if (name === "battles") { const w = gameWeek(Date.now()); return [query(c, where("week", "in", [w, gameWeek(Date.now() - 7 * 86_400_000)]))]; }
  if (name === "heat") return [query(c, where("day", "==", gameDay(Date.now())))];
  if (!uid) return [c];
  if (name === "play" || name === "placeRequests") return [c, query(c, where("userId", "==", uid))];
  if (name === "duels") return [query(c, where("players", "array-contains", uid))];
  if (name === "notifications" || name === "groupJoins" || name === "diaryNotes" || name === "reminderLog") return [query(c, where("userId", "==", uid))];
  // v6: admins read every report and follow; everyone else only their own
  if (name === "reports") return [c, query(c, where("reporterId", "==", uid))];
  if (name === "orgFollows") return [c, query(c, where("userId", "==", uid))];
  if (name === "orders" || name === "promoCodes" || name === "territoryCaptures") return [c, query(c, where("userId", "==", uid))];
  // v3.2: only this month's areas
  if (name === "territories") return [query(c, where("season", "==", new Date().toISOString().slice(0, 7)))];
  // v10: the last 7 days of map events, this week's flag likes, walks still going (updated in the last 20 minutes)
  if (name === "feed") return [query(c, where("at", ">=", new Date(Date.now() - 7 * 86_400_000).toISOString()))];
  if (name === "flagLikes") return [query(c, where("week", "==", gameWeek(Date.now())))];
  if (name === "walks") return [query(c, where("updatedAt", ">=", new Date(Date.now() - 20 * 60_000).toISOString()))];
  if (name === "news") return [c, query(c, where("status", "==", "published"))];
  if (name === "messages") return [query(c, where("participants", "array-contains", uid))];
  return [c];
}

/**
 * v13 (faster start): where the whole-collection query was refused for this person, remembered for a day, so the next
 * launch goes straight to the filtered query instead of waiting for a "permission denied" round trip first.
 */
const DENIED_KEY = "worfix.denied.v1";
const DENIED_TTL = 24 * 3_600_000;
function deniedMemo(uid: string): Record<string, number> {
  try { const m = JSON.parse(localStorage.getItem(DENIED_KEY) ?? "{}") as Record<string, Record<string, number>>; return m[uid] ?? {}; } catch { return {}; }
}
function rememberDenied(uid: string, name: string) {
  try {
    const m = JSON.parse(localStorage.getItem(DENIED_KEY) ?? "{}") as Record<string, Record<string, number>>;
    m[uid] = { ...(m[uid] ?? {}), [name]: Date.now() };
    localStorage.setItem(DENIED_KEY, JSON.stringify({ [uid]: m[uid] }));
  } catch { /* private mode */ }
}

const FIRST_CAP_MS = 3500;
let usersArrived = false;
/** True once the profiles have come in at least once (until then a missing profile means "not here yet", not "none"). */
export const profilesArrived = () => usersArrived;
function listen(name: SyncedName, uid?: string, refs: Query[] = refsFor(name, uid)) {
  let done!: () => void;
  // Speed: a slow or stuck collection never holds the whole app on the splash; after 3.5 s the screens open with what is
  // there and the data fills in as it arrives (every screen re-reads the store when it changes).
  const first = new Promise<void>((r) => { done = r; setTimeout(r, FIRST_CAP_MS); });
  let unsub: Unsubscribe = () => {};
  const skip = uid && refs.length > 1 && Date.now() - (deniedMemo(uid)[name] ?? 0) < DENIED_TTL ? 1 : 0;
  const attempt = (i: number) => {
    unsub = onSnapshot(
      refs[i],
      (snap) => { if (name === "users") usersArrived = true; handlers.onData(name, snap.docs.map((d) => d.data() as Doc)); done(); },
      (err) => {
        if (err.code === "permission-denied" && i + 1 < refs.length) { if (uid && i === 0) rememberDenied(uid, name); attempt(i + 1); return; }
        if (err.code !== "permission-denied") console.warn(`[worfix] listener "${name}" failed:`, err.message);
        handlers.onData(name, []);
        done();
      },
    );
  };
  attempt(skip);
  return { unsub: () => unsub(), first };
}

/* v3: group chats and invite codes are readable by members only, one query per group. */
let groupSubs = new Map<string, Unsubscribe[]>();
const perGroup: Record<(typeof PER_GROUP)[number], Map<string, Doc[]>> = { groupMessages: new Map(), groupCodes: new Map() };
function emitPerGroup() {
  for (const name of PER_GROUP) handlers.onData(name, [...perGroup[name].values()].flat());
}
function followGroups(groups: Doc[]) {
  const uid = authUser?.uid;
  const mine = new Set(uid ? (groups as unknown as { id: string; members: string[] }[]).filter((g) => g.members?.includes(uid)).map((g) => g.id) : []);
  for (const [id, subs] of groupSubs) {
    if (mine.has(id)) continue;
    subs.forEach((f) => f());
    groupSubs.delete(id);
    for (const name of PER_GROUP) perGroup[name].delete(id);
  }
  for (const id of mine) {
    if (groupSubs.has(id)) continue;
    groupSubs.set(id, PER_GROUP.map((name) => onSnapshot(
      query(collection(fs, name), where("groupId", "==", id)),
      (snap) => { perGroup[name].set(id, snap.docs.map((d) => d.data() as Doc)); emitPerGroup(); },
      () => { perGroup[name].set(id, []); emitPerGroup(); },
    )));
  }
  emitPerGroup();
}
function stopGroups() {
  groupSubs.forEach((subs) => subs.forEach((f) => f()));
  groupSubs = new Map();
  for (const name of PER_GROUP) perGroup[name].clear();
}

/** One document straight from the server (null when missing or not readable). */
export async function fetchDoc<T>(name: string, id: string): Promise<T | null> {
  if (!FIREBASE_ENABLED) return null;
  init();
  try { const d = await getDocFromServer(doc(fs, name, id)); return d.exists() ? (d.data() as T) : null; } catch { return null; }
}

/** v14: writes one whole document (admin settings such as siteConfig/season; the rules decide who may). */
export async function writeDoc(name: string, id: string, data: object): Promise<void> {
  init();
  const b = writeBatch(fs);
  b.set(doc(fs, name, id), data);
  await b.commit();
}

/** v15: listen to one document (presence). Fails quietly when the rules do not allow it yet. */
export function watchDoc<T>(name: string, id: string, cb: (d: T | null) => void): () => void {
  if (!FIREBASE_ENABLED) { cb(null); return () => undefined; }
  init();
  try { return onSnapshot(doc(fs, name, id), (d) => cb(d.exists() ? (d.data() as T) : null), () => cb(null)); } catch { return () => undefined; }
}
/** v15: listen to a small query (who is typing in this chat). */
export function watchWhere<T>(name: string, field: string, value: string, cb: (rows: T[]) => void): () => void {
  if (!FIREBASE_ENABLED) { cb([]); return () => undefined; }
  init();
  try { return onSnapshot(query(collection(fs, name), where(field, "==", value)), (q) => cb(q.docs.map((d) => d.data() as T)), () => cb([])); } catch { return () => undefined; }
}
/** v15: listen to a query on an array field or equality; `op` is "==" or "array-contains". Calls back with rows or null when not allowed. */
export function watchQuery<T>(name: string, field: string, op: "==" | "array-contains", value: string, cb: (rows: T[] | null) => void, max = 0): () => void {
  if (!FIREBASE_ENABLED) { cb([]); return () => undefined; }
  init();
  try {
    const q = max ? query(collection(fs, name), where(field, op, value), fsLimit(max)) : query(collection(fs, name), where(field, op, value));
    return onSnapshot(q, (r) => cb(r.docs.map((d) => d.data() as T)), () => cb(null));
  } catch { return () => undefined; }
}
/** v15: several writes in one go. `set` writes whole docs, `merge` merges. */
export async function writeMany(ops: { path: [string, string]; data: object; merge?: boolean }[]): Promise<void> {
  if (!FIREBASE_ENABLED) throw new Error("e.generic");
  init();
  const b = writeBatch(fs);
  for (const o of ops) b.set(doc(fs, o.path[0], o.path[1]), o.data, o.merge ? { merge: true } : {});
  await b.commit();
}
/** v15: merge into one document, no read first. */
export async function mergeDoc(name: string, id: string, data: object): Promise<void> {
  if (!FIREBASE_ENABLED) throw new Error("e.generic");
  init();
  const b = writeBatch(fs);
  b.set(doc(fs, name, id), data, { merge: true });
  await b.commit();
}

/** The signed-in user's ID token, for the server functions. */
export async function idToken() {
  return authUser ? authUser.getIdToken() : null;
}

export function start(h: typeof handlers) {
  started ??= (async () => {
    init();
    handlers = {
      ...h,
      onData(name, docs) { h.onData(name, docs); if (name === "groups") followGroups(docs); },
    };
    // v13 (faster start): only what the first screens need blocks the app; everything else starts right after and
    // fills in as it arrives (every screen re-reads the store when it changes).
    const pubNow = PUBLIC.filter((n) => FIRST.has(n)).map((n) => listen(n));
    const startLater = (uid?: string) => {
      const ls = uid ? PRIVATE.filter((n) => !FIRST.has(n)).map((n) => listen(n, uid)) : PUBLIC.filter((n) => !FIRST.has(n)).map((n) => listen(n));
      if (uid) privateUnsubs.push(...ls.map((l) => l.unsub));
    };
    const authKnown = new Promise<void>((resolve) => {
      onAuthStateChanged(auth, (u) => {
        authUser = u;
        privateUnsubs.forEach((f) => f());
        privateUnsubs = [];
        stopGroups();
        if (u) {
          const ls = PRIVATE.filter((n) => FIRST.has(n)).map((n) => listen(n, u.uid));
          privateUnsubs = ls.map((l) => l.unsub);
          privateReady = Promise.all(ls.map((l) => l.first)).then(() => { if (authUser === u) startLater(u.uid); });
        } else {
          [...PRIVATE, ...PER_GROUP].forEach((n) => handlers.onData(n, []));
          privateReady = Promise.resolve();
        }
        resolve();
      });
    });
    await Promise.all([...pubNow.map((l) => l.first), authKnown]);
    startLater();
    await privateReady;
  })();
  return started;
}

export const currentUid = () => authUser?.uid ?? null;
export const currentAuthEmail = () => authUser?.email ?? null;

/**
 * Asks the server (not the local cache) whether the signed-in account has a profile document.
 * Returns null when it cannot tell (offline, rules), so callers never recreate a profile on a guess.
 */
export async function profileExists(id: string): Promise<boolean | null> {
  init();
  try { return (await getDocFromServer(doc(fs, "users", id))).exists(); } catch { return null; }
}
export const authEmailVerified = () => authUser?.emailVerified ?? false;

async function synced(uid: string) {
  for (let i = 0; i < 100 && authUser?.uid !== uid; i++) await new Promise((r) => setTimeout(r, 50));
  await privateReady;
}

/** Firebase Auth error code → i18n key */
const AUTH_KEYS: Record<string, string> = {
  "auth/email-already-in-use": "e.emailTaken",
  "auth/invalid-credential": "e.badLogin",
  "auth/wrong-password": "e.badLogin",
  "auth/user-not-found": "e.badLogin",
  "auth/too-many-requests": "e.tooMany",
  "auth/weak-password": "v.passwordMix",
  "auth/network-request-failed": "e.network",
  "auth/requires-recent-login": "e.recentLogin",
  "auth/operation-not-allowed": "e.authDisabled",
  "auth/invalid-phone-number": "e.phoneInvalid",
  "auth/invalid-verification-code": "e.codeInvalid",
  "auth/code-expired": "e.codeExpired",
  "auth/missing-verification-code": "e.codeInvalid",
  "auth/quota-exceeded": "e.smsQuota",
  "auth/captcha-check-failed": "e.captcha",
  "auth/billing-not-enabled": "e.phoneBilling",
  "auth/invalid-custom-token": "e.authFailed",
  "auth/popup-closed-by-user": "e.googleClosed",
  "auth/cancelled-popup-request": "e.googleClosed",
  "auth/popup-blocked": "e.popupBlocked",
  "auth/account-exists-with-different-credential": "e.googleDiff",
  "auth/unauthorized-domain": "e.googleDomain",
};
export class CloudAuthError extends Error {
  constructor(public code: string) {
    super(AUTH_KEYS[code] ?? "e.authFailed");
    this.name = "CloudAuthError";
  }
}
const wrap = async <T>(p: Promise<T>) => {
  try { return await p; } catch (e) { throw new CloudAuthError((e as { code?: string }).code ?? "unknown"); }
};

export async function signUp(email: string, password: string) {
  init();
  const cred = await wrap(createUserWithEmailAndPassword(auth, email, password));
  await synced(cred.user.uid);
  return cred.user.uid;
}
export async function signIn(email: string, password: string) {
  init();
  const cred = await wrap(signInWithEmailAndPassword(auth, email, password));
  await synced(cred.user.uid);
  return cred.user.uid;
}

/** v13: sign in (or sign up) with a Google account. */
export async function signInGoogle() {
  init();
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  const cred = await wrap(signInWithPopup(auth, provider));
  await synced(cred.user.uid);
  return { uid: cred.user.uid, email: cred.user.email ?? "", name: cred.user.displayName ?? "", photo: cred.user.photoURL ?? null };
}

/** Sign in with a custom token from our server (Telegram login). */
export async function signInToken(token: string) {
  init();
  const cred = await wrap(signInWithCustomToken(auth, token));
  await synced(cred.user.uid);
  return cred.user.uid;
}

export async function logOut() {
  init();
  await signOut(auth);
}
const pageLang = () => (typeof document !== "undefined" ? document.documentElement.lang : "") || "uz";
/** The branded email through our server (Resend); true when it went out. Any other answer (501 not set up, 502, offline) = use Firebase's own. */
async function serverMail(name: "mail-verify" | "mail-reset", body: Record<string, unknown>, token?: string) {
  try {
    const res = await fetch(`/.netlify/functions/${name}`, {
      method: "POST", headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body),
    });
    return res.ok;
  } catch { return false; }
}
export async function sendVerification() {
  if (!authUser) throw new CloudAuthError("unknown");
  if (await serverMail("mail-verify", { lang: pageLang() }, await authUser.getIdToken())) return;
  await wrap(sendEmailVerification(authUser));
}
export async function sendReset(email: string) {
  init();
  if (await serverMail("mail-reset", { email, lang: pageLang() })) return;
  await sendPasswordResetEmail(auth, email).catch(() => undefined);
}
/** Re-authenticates with the current password, then sets the new one. */
export async function changePassword(current: string, next: string) {
  if (!authUser?.email) throw new CloudAuthError("unknown");
  await wrap(reauthenticateWithCredential(authUser, EmailAuthProvider.credential(authUser.email, current)));
  await wrap(updatePassword(authUser, next));
}
export async function refreshVerified() {
  if (!authUser) return false;
  await authUser.reload();
  if (authUser.emailVerified) await authUser.getIdToken(true);
  return authUser.emailVerified;
}
export async function deleteAuthUser() {
  if (!authUser) return;
  await deleteUser(authUser).catch(() => signOut(auth));
}

/**
 * v14 · proposal 14: clears the "not sent yet" list once Firestore confirms every queued write. Called at start, when
 * the network returns, and by the offline bar while it shows (a write acknowledged after a reload has no promise left
 * to clear its row, which kept "1 change is being sent" on screen).
 */
export async function settlePending(): Promise<boolean> {
  if (!fs || typeof navigator === "undefined" || !navigator.onLine) return false;
  try { await Promise.race([waitForPendingWrites(fs), new Promise((_, no) => setTimeout(() => no(new Error("slow")), 15_000))]); clearWaiting(); return true; }
  catch { return false; }
}

/** Calls a server function (/.netlify/functions/<name>) as the signed-in user. */
export async function callFunction(name: string, body?: unknown, method: "GET" | "POST" = "POST") {
  const token = await idToken();
  return fetch(`/.netlify/functions/${name}`, {
    method,
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: method === "POST" ? JSON.stringify(body ?? {}) : undefined,
  });
}

/**
 * v5: new notifications for other people and new chat messages I sent also go out as phone pushes.
 * The server re-reads each document and decides; this only says which ones are new.
 */
async function pushNew(ops: { name: SyncedName; id: string; data: Doc | null }[], before: Snapshot) {
  const uid = authUser?.uid;
  if (!uid) return;
  const had = (name: SyncedName) => new Set((before[name] ?? []).map((d) => d.id));
  const oldN = had("notifications"), oldM = had("messages"), oldG = had("groupMessages");
  const notifications = ops.filter((o) => o.name === "notifications" && o.data && !oldN.has(o.id) && (o.data as unknown as { userId: string }).userId !== uid).map((o) => o.id);
  const messages = ops.filter((o) => o.name === "messages" && o.data && !oldM.has(o.id) && (o.data as unknown as { from: string }).from === uid).map((o) => o.id);
  const groupMessages = ops.filter((o) => o.name === "groupMessages" && o.data && !oldG.has(o.id) && (o.data as unknown as { from: string; kind: string }).from === uid && (o.data as unknown as { kind: string }).kind === "text").map((o) => o.id);
  if (!notifications.length && !messages.length && !groupMessages.length) return;
  await callFunction("push-send", { notifications, messages, groupMessages }).catch(() => undefined);
}

/** Writes exactly the documents that differ between two snapshots (≤ 450 writes per batch). */
export async function push(before: Snapshot, after: Snapshot) {
  init();
  const ops: { name: SyncedName; id: string; data: Doc | null }[] = [];
  for (const name of SYNCED) {
    const prev = new Map((before[name] ?? []).map((d) => [d.id, JSON.stringify(d)]));
    for (const d of after[name] ?? []) {
      const cur = JSON.stringify(d);
      if (prev.get(d.id) !== cur) ops.push({ name, id: d.id, data: JSON.parse(cur) as Doc });
      prev.delete(d.id);
    }
    for (const id of prev.keys()) ops.push({ name, id, data: null });
  }
  try {
    for (let i = 0; i < ops.length; i += 450) {
      const batch = writeBatch(fs);
      for (const op of ops.slice(i, i + 450)) {
        const ref = doc(fs, op.name, op.id);
        if (op.data) batch.set(ref, op.data);
        else batch.delete(ref);
      }
      await batch.commit();
    }
    void pushNew(ops, before);
  } catch (e) {
    const err = e as { code?: string; message: string };
    handlers?.onError(err.code === "permission-denied" ? "e.serverDenied" : "e.saveFailed");
    console.error("[worfix] Firestore write failed:", err.message);
  }
}
