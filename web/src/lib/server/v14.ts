/**
 * v14 server functions:
 *  • public-stats (GET) — region totals for partners (proposal 6), cached for 30 minutes;
 *  • telegram (POST)   — the Telegram bot webhook: /start <code> links an account (proposal 28);
 *  • telegram-link (POST) — a one-time code for linking, for the signed-in user;
 *  • translate (POST)  — mission text in the reader's language through the AI (proposal 13).
 */
import { randomUUID } from "node:crypto";
import { aggregateStats, type PublicStats } from "../domain/stats";
import type { Mission, Submission, UserProfile } from "../domain/types";
import { AiError, gemini } from "../ai/server";
import { adminDb, adminReady, caller, notConfigured, tooMany } from "./admin";
import { handleAdminCallback, handleAdminCommand } from "./admin-bot";
import { handleChannelCallback, handleChannelCommand } from "./channel";

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) => Response.json(body, { status, headers });
const ipOf = (req: Request) => req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "?";

/* ───────────── public-stats ───────────── */
let cached: { at: number; data: PublicStats } | null = null;
export async function handlePublicStats(req: Request): Promise<Response> {
  if (!adminReady()) return notConfigured();
  if (tooMany(`stats:${ipOf(req)}`, 30)) return json({ error: "e.tooMany" }, 429);
  if (!cached || Date.now() - cached.at > 30 * 60_000) {
    const db = adminDb();
    const [subs, missions, users] = await Promise.all([
      db.collection("submissions").where("verificationStatus", "==", "approved").get(),
      db.collection("missions").get(),
      db.collection("users").get(),
    ]);
    cached = {
      at: Date.now(),
      data: aggregateStats(subs.docs.map((d) => d.data() as Submission), missions.docs.map((d) => d.data() as Mission),
        users.docs.map((d) => { const u = d.data() as UserProfile; return { id: d.id, province: u.province }; })),
    };
  }
  return json(cached.data, 200, { "cache-control": "public, max-age=1800" });
}

/* ───────────── Telegram ───────────── */
const TG = () => process.env.TELEGRAM_BOT_TOKEN ?? "";
export const telegramReady = () => Boolean(TG());
async function tgSend(chatId: number | string, text: string, link?: string | null) {
  if (!telegramReady()) return false;
  const site = process.env.SITE_URL || "https://worfix.site";
  const body: Record<string, unknown> = { chat_id: chatId, text, disable_web_page_preview: true };
  if (link) body.reply_markup = { inline_keyboard: [[{ text: "WORFIX", url: `${site}${link.startsWith("/") ? "" : "/"}${link}` }]] };
  const r = await fetch(`https://api.telegram.org/bot${TG()}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  return Boolean(r?.ok);
}

/** Sends a notification to the user's linked Telegram chat, if there is one (called next to the phone push). */
export async function telegramNotify(user: UserProfile, title: string, body: string, link?: string | null) {
  const chat = (user as { telegramChatId?: number | null }).telegramChatId;
  if (!chat || !telegramReady()) return false;
  return tgSend(chat, `${title}\n${body}`, link);
}

/** A short one-time code; the user sends "/start CODE" to the bot (the settings page opens t.me/<bot>?start=CODE). */
export async function handleTelegramLink(req: Request): Promise<Response> {
  if (!adminReady()) return notConfigured();
  if (!telegramReady()) return json({ error: "tg.off" }, 503);
  const uid = await caller(req);
  if (!uid) return json({ error: "e.signIn" }, 401);
  if (tooMany(`tglink:${uid}`, 6)) return json({ error: "e.tooMany" }, 429);
  const code = randomUUID().replace(/-/g, "").slice(0, 16);
  await adminDb().doc(`telegramCodes/${code}`).set({ userId: uid, at: new Date().toISOString() });
  return json({ code, bot: process.env.TELEGRAM_BOT_NAME ?? "worfix_bot" });
}

/** The webhook. Telegram sends the secret in a header (set with setWebhook secret_token). */
export async function handleTelegram(req: Request): Promise<Response> {
  if (!adminReady() || !telegramReady()) return notConfigured();
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET ?? "";
  if (!secret || req.headers.get("x-telegram-bot-api-secret-token") !== secret) return json({ ok: false }, 403);
  const upd = (await req.json().catch(() => ({}))) as { message?: { chat?: { id: number }; text?: string }; callback_query?: { id: string; from?: { id: number }; data?: string; message?: { chat?: { id: number }; message_id?: number } } };
  if (upd.callback_query) {
    const done = await handleAdminCallback(upd.callback_query).catch((e) => { console.error("[admin-callback]", e); return true; });
    if (!done) await handleChannelCallback(upd.callback_query).catch((e) => console.error("[channel-callback]", e));
    return json({ ok: true });
  }
  const chatId = upd.message?.chat?.id;
  const text = (upd.message?.text ?? "").trim();
  if (!chatId) return json({ ok: true });
  const db = adminDb();
  const m = /^\/start\s+([a-f0-9]{16})$/.exec(text);
  if (m) {
    const ref = db.doc(`telegramCodes/${m[1]}`);
    const c = (await ref.get()).data() as { userId: string; at: string } | undefined;
    if (!c || Date.now() - Date.parse(c.at) > 30 * 60_000) { await tgSend(chatId, "Kod eskirgan. WORFIX sozlamalaridan qaytadan ulang.\nКод устарел. Подключите заново в настройках WORFIX."); return json({ ok: true }); }
    await db.doc(`users/${c.userId}`).update({ telegramChatId: chatId });
    await db.batch().delete(ref).commit();
    await tgSend(chatId, "WORFIX ulandi: eslatmalar va yangi missiyalar shu yerga keladi.\nWORFIX подключён: напоминания и новые миссии будут приходить сюда.", "/app");
    return json({ ok: true });
  }
  if (await handleAdminCommand(chatId, text).catch((e) => { console.error("[admin-command]", e); return false; })) return json({ ok: true });
  if (await handleChannelCommand(chatId, text).catch(() => false)) return json({ ok: true });
  if (text === "/stop") {
    const snap = await db.collection("users").where("telegramChatId", "==", chatId).limit(5).get();
    await Promise.all(snap.docs.map((d) => d.ref.update({ telegramChatId: null })));
    await tgSend(chatId, "Uzildi. / Отключено.");
    return json({ ok: true });
  }
  await tgSend(chatId, "WORFIX: mahallangizdagi ko'ngillilik missiyalari.\nUlash uchun ilovada Sozlamalar → Xabarlar → Telegram.", "/app");
  return json({ ok: true });
}

/* ───────────── translate ───────────── */
const LANG_NAME: Record<string, string> = { uz: "Uzbek (Latin script)", ru: "Russian", en: "English" };
export async function handleTranslate(req: Request): Promise<Response> {
  const uid = adminReady() ? await caller(req) : null;
  if (tooMany(`tr:${uid ?? ipOf(req)}`, 20)) return json({ error: "e.tooMany" }, 429);
  const { texts, to } = ((await req.json().catch(() => ({}))) ?? {}) as { texts?: string[]; to?: string };
  if (!Array.isArray(texts) || !texts.length || !LANG_NAME[to ?? ""]) return json({ error: "e.badRequest" }, 400);
  const items = texts.slice(0, 8).map((s) => String(s ?? "").slice(0, 2000));
  try {
    const { data } = await gemini({
      system: `You translate volunteer mission texts into ${LANG_NAME[to!]}. Keep names of people, places and organizations. Same meaning, plain words.`,
      parts: [{ text: JSON.stringify(items) }],
      schema: { type: "object", properties: { texts: { type: "array", items: { type: "string" } } }, required: ["texts"] },
      temperature: 0.1, deadline: Date.now() + 20_000,
    });
    const out = data as { texts?: unknown };
    const arr = Array.isArray(out?.texts) ? out.texts.map((x) => String(x)) : [];
    if (arr.length !== items.length) throw new Error("shape");
    return json({ texts: arr }, 200, { "cache-control": "private, max-age=86400" });
  } catch (e) { return json({ error: e instanceof AiError ? e.key : "tr.failed" }, e instanceof AiError ? e.status : 502); }
}
