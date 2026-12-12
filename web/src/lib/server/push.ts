/**
 * Server-only: phone push notifications for the WORFIX app (Android and iOS, through Firebase Cloud Messaging).
 *
 *  • push-register / push-unregister: the app hands over its FCM token after sign-in (pushTokens/{sha256(token)}).
 *  • push-send: after the app writes in-app notifications or chat messages, it asks the server to deliver
 *    them as pushes. The server re-reads every document and only sends what is real, fresh and addressed
 *    to someone else, once (pushLog).
 *  • pushNotification(): server-side writers (AI review, promo codes, territory decay) call it directly.
 *  • runStreakReminders(): the daily "your streak ends today" push (cron in wrangler.jsonc).
 *
 * Uses the same service account as Firestore (FIREBASE_SERVICE_ACCOUNT); the cloud-platform scope covers FCM.
 */
import { telegramNotify } from "./v14";
import { gameDay } from "../game/core";
import { seasonOf } from "../domain/territory";
import type { Submission, Territory } from "../domain/types";
import { DICT } from "../i18n/dict";
import type { Group, GroupMessage, Lang, Message, Notification, UserProfile } from "../domain/types";
import { adminDb, adminReady, caller, notConfigured, tooMany } from "./admin";
import type { Firestore } from "./firestore-rest";
import { EMAIL, EMAIL_NOTIFICATIONS, mailReady, notificationEmail, sendMail, siteUrl } from "./mail";

const json = (body: unknown, status = 200) => Response.json(body, { status });
const FRESH_MS = 10 * 60_000;

export interface PushToken { userId: string; token: string; platform: "android" | "ios"; updatedAt: string }
export interface PushMessage { title: string; body: string; link: string | null; tag?: string }

export async function sha256(text: string) {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  return [...d].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const interpolate = (s: string, v: Record<string, unknown>) => s.replace(/\{(\w+)\}/g, (_, k: string) => (v[k] == null ? "" : String(v[k])));
export function tr(lang: Lang, key: string, values: Record<string, unknown> = {}) {
  const s = DICT[lang]?.[key] ?? DICT.en[key];
  return s === undefined ? key : interpolate(s, values);
}
export const langOf = (u: Partial<UserProfile> | undefined): Lang => (u?.language === "ru" || u?.language === "en" ? u.language : "uz");

/** The push text of an in-app notification, in the reader's language; null for v1 plain-text ones. */
export function notificationText(n: Pick<Notification, "title" | "message">, lang: Lang): { title: string; body: string } | null {
  if (!n.title.startsWith("n.") || DICT.en[`${n.title}.t`] === undefined) return null;
  let v: Record<string, unknown> = {};
  try { v = JSON.parse(n.message) as Record<string, unknown>; } catch { /* no values */ }
  return { title: tr(lang, `${n.title}.t`, v), body: tr(lang, `${n.title}.b`, v) };
}

/** Sends one message to every device of a user. Forgets tokens FCM says are gone. Returns how many devices got it. */
export async function sendToUser(db: Firestore, userId: string, msg: PushMessage): Promise<number> {
  if (db.emulator) return 0;
  const snap = await db.collection("pushTokens").where("userId", "==", userId).limit(10).get();
  if (snap.empty) return 0;
  const auth = `Bearer ${await db.token()}`;
  let sent = 0;
  await Promise.all(snap.docs.map(async (d) => {
    const t = d.data() as PushToken;
    const data: Record<string, string> = { link: msg.link ?? "/app/notifications" };
    const res = await fetch(`https://fcm.googleapis.com/v1/projects/${db.projectId}/messages:send`, {
      method: "POST",
      headers: { authorization: auth, "content-type": "application/json" },
      body: JSON.stringify({
        message: {
          token: t.token,
          notification: { title: msg.title.slice(0, 120), body: msg.body.slice(0, 400) },
          data,
          android: {
            priority: "high",
            notification: { icon: "ic_stat_worfix", color: "#1fa84a", channel_id: "worfix", tag: msg.tag, default_sound: true },
          },
          apns: { payload: { aps: { sound: "default", "thread-id": msg.tag ?? "worfix" } } },
        },
      }),
    }).catch(() => null);
    if (res?.ok) { sent += 1; return; }
    const text = res ? await res.text().catch(() => "") : "";
    if (res && (res.status === 404 || /UNREGISTERED|INVALID_ARGUMENT.*token/i.test(text))) await db.batch().delete(d.ref).commit().catch(() => {});
    else if (res) console.warn("[push] FCM", res.status, text.slice(0, 200));
  }));
  return sent;
}

/** Delivers one in-app notification as a push, at most once. */
export async function pushNotification(db: Firestore, n: Notification) {
  try {
    if (!(await claim(db, `n_${n.id}`))) return 0;
    const u = (await db.doc(`users/${n.userId}`).get()).data() as UserProfile | undefined;
    if (!u || u.status === "deleted") return 0;
    const text = notificationText(n, langOf(u));
    if (!text) return 0;
    await emailNotification(db, n, u, text);
    // v14: the same message in Telegram, for people who linked the bot
    await telegramNotify(u, text.title, text.body, n.link).catch(() => false);
    return await sendToUser(db, n.userId, { ...text, link: n.link, tag: n.title });
  } catch (e) {
    console.warn("[push] notification", (e as Error).message);
    return 0;
  }
}

/** The few notifications that matter outside the app (certificate, organization decision, promo code), by email, once. */
async function emailNotification(db: Firestore, n: Notification, u: UserProfile, text: { title: string; body: string }) {
  if (!mailReady() || !EMAIL_NOTIFICATIONS.has(n.title) || !u.email || !EMAIL.test(u.email)) return;
  if ((u as { emailNotifications?: boolean }).emailNotifications === false) return; // an opt-out, when the app offers one
  if (!(await claim(db, `e_${n.id}`))) return;
  const link = n.link ? `${siteUrl()}${n.link.startsWith("/") ? "" : "/"}${n.link}` : null;
  const mail = notificationEmail(langOf(u), { ...text, url: link });
  await sendMail({ to: u.email, idempotencyKey: `n-${n.id}`, ...mail });
}

/** True the first time a key is claimed (pushLog/{key} is created atomically). */
async function claim(db: Firestore, key: string) {
  try {
    await db.batch().create(db.doc(`pushLog/${key}`), { at: new Date().toISOString() }).commit();
    return true;
  } catch {
    return false;
  }
}

/* ───────────── handlers ───────────── */

export async function handlePushRegister(req: Request): Promise<Response> {
  if (!adminReady()) return notConfigured();
  const uid = await caller(req);
  if (!uid) return json({ error: "e.signIn" }, 401);
  if (tooMany(`pushreg:${uid}`, 20)) return json({ error: "ai.tooMany" }, 429);
  const body = (await req.json().catch(() => ({}))) as { token?: string; platform?: string };
  const token = String(body.token ?? "").trim();
  if (token.length < 20 || token.length > 4096) return json({ error: "ai.badRequest" }, 400);
  const platform = body.platform === "ios" ? "ios" : "android";
  const db = adminDb();
  await db.doc(`pushTokens/${await sha256(token)}`).set({ userId: uid, token, platform, updatedAt: new Date().toISOString() } satisfies PushToken);
  return json({ ok: true });
}

export async function handlePushUnregister(req: Request): Promise<Response> {
  if (!adminReady()) return notConfigured();
  const uid = await caller(req);
  if (!uid) return json({ error: "e.signIn" }, 401);
  const body = (await req.json().catch(() => ({}))) as { token?: string };
  const token = String(body.token ?? "");
  if (!token) return json({ ok: true });
  const db = adminDb();
  const ref = db.doc(`pushTokens/${await sha256(token)}`);
  const cur = (await ref.get()).data() as PushToken | undefined;
  if (cur?.userId === uid) await db.batch().delete(ref).commit();
  return json({ ok: true });
}

/** The app asks for pushes of notifications and chat messages it has just written. */
export async function handlePushSend(req: Request): Promise<Response> {
  if (!adminReady()) return notConfigured();
  const uid = await caller(req);
  if (!uid) return json({ error: "e.signIn" }, 401);
  if (tooMany(`pushsend:${uid}`, 40)) return json({ error: "ai.tooMany" }, 429);
  const body = (await req.json().catch(() => ({}))) as { notifications?: unknown; messages?: unknown; groupMessages?: unknown };
  const ids = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && /^[\w-]{4,80}$/.test(x)).slice(0, 60) : []);
  const db = adminDb();
  const now = Date.now();
  let sent = 0;

  for (const id of ids(body.notifications)) {
    const n = (await db.doc(`notifications/${id}`).get()).data() as Notification | undefined;
    if (!n || n.userId === uid || now - Date.parse(n.createdAt) > FRESH_MS) continue;
    sent += await pushNotification(db, n);
  }

  const people = new Map<string, UserProfile | undefined>();
  const person = async (id: string) => {
    if (!people.has(id)) people.set(id, (await db.doc(`users/${id}`).get()).data() as UserProfile | undefined);
    return people.get(id);
  };
  for (const id of ids(body.messages)) {
    const m = (await db.doc(`messages/${id}`).get()).data() as Message | undefined;
    if (!m || m.from !== uid || now - Date.parse(m.createdAt) > FRESH_MS) continue;
    if (!(await claim(db, `m_${id}`))) continue;
    const from = await person(uid);
    for (const to of m.participants.filter((p) => p !== uid)) {
      const u = await person(to);
      if (!u) continue;
      const lang = langOf(u);
      const text = m.kind === "text" ? m.text.replace(/\s+/g, " ").trim() : tr(lang, m.kind === "invite" ? "push.invite" : "push.groupInvite");
      sent += await sendToUser(db, to, { title: from?.fullName ?? "WORFIX", body: text.length > 140 ? `${text.slice(0, 137)}…` : text, link: `/app/chat/${uid}`, tag: `chat_${uid}` });
    }
  }

  // v13: group chat — everyone else in the group, one push per message, grouped per group on the phone
  for (const id of ids(body.groupMessages)) {
    const m = (await db.doc(`groupMessages/${id}`).get()).data() as GroupMessage | undefined;
    if (!m || m.from !== uid || m.kind !== "text" || m.hiddenAt || now - Date.parse(m.createdAt) > FRESH_MS) continue;
    const g = (await db.doc(`groups/${m.groupId}`).get()).data() as Group | undefined;
    if (!g || !g.members.includes(uid)) continue;
    if (!(await claim(db, `gm_${id}`))) continue;
    const from = await person(uid);
    const first = (from?.fullName ?? "WORFIX").split(/\s+/)[0];
    const text = m.text.replace(/\s+/g, " ").trim();
    for (const to of g.members.filter((p) => p !== uid).slice(0, 60)) {
      const u = await person(to);
      if (!u || u.status !== "active") continue;
      sent += await sendToUser(db, to, { title: g.name, body: `${first}: ${text.length > 120 ? `${text.slice(0, 117)}…` : text}`, link: `/app/groups/${g.id}`, tag: `group_${g.id}` });
    }
  }
  return json({ ok: true, sent });
}

/* ───────────── daily: "your streak ends today" ───────────── */

/** Everyone whose streak (2+ days) ends tonight unless a mission is approved today (UTC days, as in rewards.ts). */
export async function runStreakReminders(now = Date.now(), given?: Firestore) {
  if (!given && !adminReady()) return { skipped: "not configured" };
  const db = given ?? adminDb();
  const today = new Date(now).toISOString().slice(0, 10);
  const yesterday = new Date(now - 86_400_000).toISOString().slice(0, 10);
  const snap = await db.collection("users").where("lastApprovedDay", "==", yesterday).get();
  let sent = 0;
  for (const d of snap.docs) {
    const u = d.data() as UserProfile;
    if (u.streak < 2 || u.status !== "active") continue;
    if (!(await claim(db, `s_${u.id}_${today}`))) continue;
    const lang = langOf(u);
    sent += await sendToUser(db, u.id, { title: tr(lang, "push.streak.t", { n: u.streak }), body: tr(lang, "push.streak.b"), link: "/app/map", tag: "streak" });
  }
  return { day: today, candidates: snap.size, sent };
}

/** v13: 18:00 — people who opened yesterday's gift but not today's (a streak worth keeping) get one nudge. */
export async function runGiftReminders(now = Date.now(), given?: Firestore) {
  if (!given && !adminReady()) return { skipped: "not configured" };
  const db = given ?? adminDb();
  const today = gameDay(now), yesterday = gameDay(now - 86_400_000);
  const snap = await db.collection("play").where("chestDay", "==", yesterday).get();
  let sent = 0;
  for (const d of snap.docs) {
    const uid = d.id;
    if (!(await claim(db, `g_${uid}_${today}`))) continue;
    const u = (await db.doc(`users/${uid}`).get()).data() as UserProfile | undefined;
    if (!u || u.status !== "active") continue;
    const lang = langOf(u);
    sent += await sendToUser(db, uid, { title: tr(lang, "push.gift.t"), body: tr(lang, "push.gift.b"), link: "/app/map", tag: "gift" });
  }
  return { day: today, candidates: snap.size, sent };
}

/** v13: ground taken from someone is theirs to win back for 24 h; about 3 h before it is lost for good, remind once. */
export async function runDefenseReminders(now = Date.now(), given?: Firestore) {
  if (!given && !adminReady()) return { skipped: "not configured" };
  const db = given ?? adminDb();
  const snap = await db.collection("territories").where("season", "==", seasonOf(now)).get();
  let sent = 0;
  for (const d of snap.docs) {
    const t = d.data() as Territory;
    const due = (t.pending ?? []).filter((p) => { const left = Date.parse(p.at) + 86_400_000 - now; return left > 0 && left <= 3 * 3_600_000; });
    if (!due.length) continue;
    const first = Math.min(...due.map((p) => Date.parse(p.at)));
    if (!(await claim(db, `d_${t.userId}_${first}`))) continue;
    const subs = (await db.collection("submissions").where("userId", "==", t.userId).get()).docs.map((x) => x.data() as Submission);
    // already submitted something since the loss: it is in review, no need to nag
    if (subs.some((x) => Date.parse(x.timestamp) >= first)) continue;
    const u = (await db.doc(`users/${t.userId}`).get()).data() as UserProfile | undefined;
    if (!u || u.status !== "active") continue;
    const lang = langOf(u);
    const hours = Math.max(1, Math.ceil((first + 86_400_000 - now) / 3_600_000));
    sent += await sendToUser(db, t.userId, { title: tr(lang, "push.defend.t", { n: due.length }), body: tr(lang, "push.defend.b", { h: hours }), link: "/app/missions", tag: "defend" });
  }
  return { checked: snap.size, sent };
}
