/**
 * The official Telegram channel, run by the same bot as the notifications.
 *  • A new published mission and the weekly numbers become DRAFTS (`channelDrafts/<id>`).
 *  • By default each draft goes to the admins' Telegram with two buttons, "Post" and "Skip" (nothing reaches
 *    the channel without a tap). With TELEGRAM_CHANNEL_AUTO=1 it is posted straight away.
 *  • Needs: TELEGRAM_BOT_TOKEN, TELEGRAM_CHANNEL_ID (@name or -100…), the bot an admin of the channel with
 *    "Post messages", and at least one admin who linked Telegram in Settings (for the approval messages).
 * Only totals and public mission data go out: no names, no photos of people.
 */
import type { Firestore } from "./firestore-rest";
import { aggregateStats } from "../domain/stats";
import type { Mission, Submission, UserProfile } from "../domain/types";
import { gemini } from "../ai/server";
import { adminDb, adminReady } from "./admin";

const TOKEN = () => process.env.TELEGRAM_BOT_TOKEN ?? "";
const CHANNEL = () => (process.env.TELEGRAM_CHANNEL_ID ?? "").trim();
const SITE = () => process.env.SITE_URL || "https://worfix.site";
export const channelReady = () => Boolean(TOKEN() && CHANNEL());

async function tg(method: string, body: Record<string, unknown>) {
  const r = await fetch(`https://api.telegram.org/bot${TOKEN()}/${method}`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  }).catch(() => null);
  return r?.ok ? ((await r.json().catch(() => null)) as { ok?: boolean; result?: unknown } | null) : null;
}

export interface Draft {
  id: string;
  kind: "mission" | "weekly" | "test";
  text: string;
  link: string | null;
  button: string;
  status: "pending" | "sent" | "posted" | "skipped";
  createdAt: string;
  postedAt?: string | null;
}

/* ───────────── text ───────────── */
const MONTHS = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"];
/** "14 dekabr, 09:30" in Tashkent time (UTC+5, no daylight saving). */
export function uzDate(iso: string) {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "";
  const d = new Date(t + 5 * 3_600_000);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}, ${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
}
const clip = (s: string, n: number) => { const t = s.replace(/\s+/g, " ").trim(); return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t; };

/** One warm sentence from the AI, built only from the facts given; null when the AI is off or slow. */
async function hook(kind: string, facts: string): Promise<string | null> {
  try {
    const { data } = await gemini({
      system: "You write one short, warm invitation sentence (max 18 words) in Uzbek (Latin script) for a volunteering Telegram channel. Use only the facts given, invent nothing, no hashtags, no emoji, no exclamation marks.",
      parts: [{ text: `${kind}: ${facts}` }],
      schema: { type: "object", properties: { line: { type: "string" } }, required: ["line"] },
      temperature: 0.6, deadline: Date.now() + 9_000,
    });
    const line = String((data as { line?: unknown })?.line ?? "").trim();
    return line && line.length <= 160 ? line : null;
  } catch { return null; }
}

export async function missionDraft(m: Mission): Promise<Draft> {
  const left = Math.max(0, m.capacity - m.participantsCount);
  const intro = await hook("New mission", `${m.title}; ${m.location}; ${clip(m.description, 200)}`);
  const lines = [
    "🌿 Yangi missiya",
    "",
    m.title,
    ...(intro ? ["", intro] : []),
    "",
    `📍 ${m.location}`,
    `🗓 ${uzDate(m.date)}`,
    `👥 ${left} ta joy bor`,
    `🎯 +${m.rewardXP} XP · ${m.rewardPoints} Fixcoin`,
  ];
  return { id: `m_${m.id}`, kind: "mission", text: lines.join("\n"), link: `/missions/${m.id}`, button: "Qo‘shilish", status: "pending", createdAt: new Date().toISOString() };
}

async function loadStats(db: Firestore) {
  const [subs, missions, users] = await Promise.all([
    db.collection("submissions").where("verificationStatus", "==", "approved").get(),
    db.collection("missions").get(),
    db.collection("users").get(),
  ]);
  return aggregateStats(subs.docs.map((d) => d.data() as Submission), missions.docs.map((d) => d.data() as Mission),
    users.docs.map((d) => { const u = d.data() as UserProfile; return { id: d.id, province: u.province }; }));
}

export async function weeklyDraft(db: Firestore, key: string): Promise<Draft> {
  const s = await loadStats(db);
  const best = [...s.regions].sort((a, b) => b.missions - a.missions)[0];
  const intro = await hook("Weekly numbers", `last 30 days: ${s.month.missions} missions, ${Math.round(s.month.hours)} hours, ${s.month.people} volunteers`);
  const lines = [
    "📊 WORFIX raqamlarda",
    ...(intro ? ["", intro] : []),
    "",
    `So‘nggi 30 kunda: ${s.month.missions} ta tasdiqlangan missiya, ${Math.round(s.month.hours)} soat, ${s.month.people} ko‘ngilli.`,
    `Hammasi bo‘lib: ${s.total.missions} missiya, ${Math.round(s.total.hours)} soat, ${s.total.people} ko‘ngilli, ${s.total.organizations} tashkilot.`,
    ...(best && best.province && best.province !== "—" ? [`Eng faol hudud: ${best.province}.`] : []),
  ];
  return { id: `w_${key}`, kind: "weekly", text: lines.join("\n"), link: "/stats", button: "Batafsil statistika", status: "pending", createdAt: new Date().toISOString() };
}

/* ───────────── sending ───────────── */
async function postToChannel(d: Draft) {
  const body: Record<string, unknown> = { chat_id: CHANNEL(), text: d.text, disable_web_page_preview: true };
  if (d.link) body.reply_markup = { inline_keyboard: [[{ text: d.button, url: `${SITE()}${d.link}` }]] };
  const r = await tg("sendMessage", body);
  return Boolean(r?.ok);
}

async function adminChats(db: Firestore): Promise<number[]> {
  const out = new Set<number>();
  for (const role of ["admin", "super_admin"]) {
    const snap = await db.collection("users").where("role", "==", role).get();
    for (const x of snap.docs) {
      const u = x.data() as UserProfile & { telegramChatId?: number | null };
      if (u.status === "active" && u.telegramChatId) out.add(u.telegramChatId);
    }
  }
  return [...out];
}

async function askAdmins(d: Draft, chats: number[]) {
  let ok = 0;
  for (const chat of chats) {
    const r = await tg("sendMessage", {
      chat_id: chat, disable_web_page_preview: true,
      text: `Kanal uchun post tayyor:\n\n${d.text}`,
      reply_markup: { inline_keyboard: [[{ text: "✅ Joylash", callback_data: `ch:post:${d.id}` }, { text: "✖ O‘tkazib yuborish", callback_data: `ch:skip:${d.id}` }]] },
    });
    if (r?.ok) ok++;
  }
  return ok > 0;
}

/** Posts at once (auto mode) or asks the admins; returns the new status. */
async function dispatch(db: Firestore, d: Draft, chats: number[]): Promise<Draft["status"]> {
  if (process.env.TELEGRAM_CHANNEL_AUTO === "1") {
    if (await postToChannel(d)) { await db.doc(`channelDrafts/${d.id}`).set({ ...d, status: "posted", postedAt: new Date().toISOString() }); return "posted"; }
    return "pending";
  }
  if (!chats.length) return "pending";
  const ok = await askAdmins(d, chats);
  const status = ok ? "sent" : "pending";
  await db.doc(`channelDrafts/${d.id}`).set({ ...d, status });
  return status;
}

/* ───────────── the cron job (every 30 minutes) ───────────── */
export async function runChannelJob(now = Date.now(), given?: Firestore) {
  if (!given && !adminReady()) return { skipped: "not configured" };
  if (!channelReady()) return { skipped: "channel not set" };
  const db = given ?? adminDb();
  const stateRef = db.doc("channelState/main");
  const state = (await stateRef.get()).data() as { startedAt?: string; lastWeekly?: string } | undefined;
  if (!state?.startedAt) { await stateRef.set({ startedAt: new Date(now).toISOString() }); return { started: true }; }

  const chats = await adminChats(db);
  const known = new Map((await db.collection("channelDrafts").get()).docs.map((x) => [x.id, x.data() as Draft]));
  let created = 0, dispatched = 0;

  const fresh = (await db.collection("missions").where("status", "==", "published").get()).docs.map((x) => x.data() as Mission)
    .filter((m) => !m.isDemo && m.source !== "agent" && !m.organizationId.startsWith("agent") && (m.publishedAt ?? m.createdAt) >= state.startedAt! && Date.parse(m.date) > now && !known.has(`m_${m.id}`))
    .slice(0, 5);
  for (const m of fresh) { const d = await missionDraft(m); known.set(d.id, d); created++; if ((await dispatch(db, d, chats)) !== "pending") dispatched++; else await db.doc(`channelDrafts/${d.id}`).set(d); }

  // Mondays 09:00–09:29 in Tashkent (04:00 UTC)
  const at = new Date(now);
  if (at.getUTCDay() === 1 && at.getUTCHours() === 4 && at.getUTCMinutes() < 30) {
    const key = at.toISOString().slice(0, 10);
    if (state.lastWeekly !== key) {
      const d = await weeklyDraft(db, key);
      created++; if ((await dispatch(db, d, chats)) !== "pending") dispatched++; else await db.doc(`channelDrafts/${d.id}`).set(d);
      await stateRef.set({ ...state, lastWeekly: key });
    }
  }

  // drafts that waited because no admin had Telegram linked yet
  for (const d of [...known.values()].filter((x) => x.status === "pending" && x.kind !== "test").slice(0, 5)) {
    if (!chats.length && process.env.TELEGRAM_CHANNEL_AUTO !== "1") break;
    if ((await dispatch(db, d, chats)) !== "pending") dispatched++;
  }
  return { created, dispatched, admins: chats.length };
}

/* ───────────── what the bot does with the admin's taps and commands ───────────── */
async function isAdminChat(db: Firestore, chatId: number) {
  const snap = await db.collection("users").where("telegramChatId", "==", chatId).limit(5).get();
  return snap.docs.some((x) => { const u = x.data() as UserProfile; return (u.role === "admin" || u.role === "super_admin") && u.status === "active"; });
}

export async function handleChannelCallback(cb: { id: string; from?: { id: number }; data?: string; message?: { chat?: { id: number }; message_id?: number } }) {
  const m = /^ch:(post|skip):(.+)$/.exec(cb.data ?? "");
  if (!m) return false;
  const answer = (text: string) => tg("answerCallbackQuery", { callback_query_id: cb.id, text, show_alert: false });
  if (!adminReady() || !channelReady()) { await answer("Kanal sozlanmagan"); return true; }
  const db = adminDb();
  const chat = cb.message?.chat?.id ?? cb.from?.id;
  if (!chat || !(await isAdminChat(db, chat))) { await answer("Ruxsat yo‘q"); return true; }
  const ref = db.doc(`channelDrafts/${m[2]}`);
  const d = (await ref.get()).data() as Draft | undefined;
  if (!d) { await answer("Post topilmadi"); return true; }
  const done = async (status: Draft["status"], note: string) => {
    await answer(note);
    if (cb.message?.message_id) await tg("editMessageReplyMarkup", { chat_id: chat, message_id: cb.message.message_id, reply_markup: { inline_keyboard: [] } });
    await tg("sendMessage", { chat_id: chat, text: note });
    return status;
  };
  if (d.status === "posted" || d.status === "skipped") { await answer(d.status === "posted" ? "Allaqachon joylangan" : "Allaqachon o‘tkazib yuborilgan"); return true; }
  if (m[1] === "skip") { await ref.set({ ...d, status: "skipped" }); await done("skipped", "O‘tkazib yuborildi."); return true; }
  if (await postToChannel(d)) { await ref.set({ ...d, status: "posted", postedAt: new Date().toISOString() }); await done("posted", "Kanalga joylandi."); }
  else await answer("Joylab bo‘lmadi: bot kanalda admin ekanini va TELEGRAM_CHANNEL_ID ni tekshiring");
  return true;
}

/** Admin-only chat commands: /kanal (test post) and /hafta (the weekly numbers as a draft now). */
export async function handleChannelCommand(chatId: number, text: string) {
  if (text !== "/kanal" && text !== "/hafta") return false;
  if (!adminReady() || !(await isAdminChat(adminDb(), chatId))) return false;
  const reply = (t: string) => tg("sendMessage", { chat_id: chatId, text: t });
  if (!channelReady()) { await reply("Kanal sozlanmagan: Cloudflare'da TELEGRAM_CHANNEL_ID ni kiriting."); return true; }
  const db = adminDb();
  if (text === "/kanal") {
    const d: Draft = { id: `t_${Date.now()}`, kind: "test", text: "WORFIX kanali ulandi. Bu yerda yangi missiyalar va hafta natijalari chiqadi.", link: null, button: "", status: "pending", createdAt: new Date().toISOString() };
    await reply((await postToChannel(d)) ? "Sinov posti kanalga joylandi." : "Joylab bo‘lmadi. Bot kanalda admin ekanini (Post messages) va TELEGRAM_CHANNEL_ID to‘g‘riligini tekshiring.");
    return true;
  }
  const d = await weeklyDraft(db, `manual_${Date.now()}`);
  await db.doc(`channelDrafts/${d.id}`).set(d);
  await dispatch(db, d, [chatId]);
  return true;
}
