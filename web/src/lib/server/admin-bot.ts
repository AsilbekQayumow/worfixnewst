/**
 * The admin panel inside the Telegram bot: /admin shows what is waiting, buttons open the right place on the site,
 * and the cron (every 30 minutes) sends the admins what needs them: new organizations, reports and orders, a long
 * review queue, new app errors, and a short morning summary. Quiet at night (no sound 22:00-07:00 Tashkent time).
 * The same cron writes a heartbeat that /health reads, so a stopped cron is noticed.
 */
import type { Firestore } from "./firestore-rest";
import { adminChats, isAdminChat, SITE, tg } from "./channel";
import { adminDb, adminReady } from "./admin";

export interface Counts { orgs: number; reports: number; orders: number; reviews: number }
export async function adminCounts(db: Firestore): Promise<Counts> {
  const n = async (c: string, f: string, ...vals: string[]) => { let t = 0; for (const v of vals) t += (await db.collection(c).where(f, "==", v).get()).size; return t; };
  const [orgs, reports, orders, reviews] = await Promise.all([
    n("organizations", "verificationStatus", "pending"), n("reports", "status", "open", "reviewing"), n("orders", "status", "placed", "processing"), n("submissions", "verificationStatus", "pending"),
  ]);
  return { orgs, reports, orders, reviews };
}

const link = (path: string) => `${SITE()}${path}`;
export function summaryText(c: Counts): string {
  const row = (e: string, label: string, v: number) => `${v ? e : "✅"} ${label}: <b>${v}</b>`;
  return ["🛠 <b>WORFIX admin</b>", "", row("🔎", "Tekshiruvni kutayotgan ishlar", c.reviews), row("🏢", "Yangi tashkilotlar", c.orgs), row("🚩", "Ochiq shikoyatlar", c.reports), row("🛒", "Do‘kon buyurtmalari", c.orders)].join("\n");
}
export function adminMenu(c?: Counts) {
  return { inline_keyboard: [
    [{ text: `🔎 Tekshiruv${c?.reviews ? ` (${c.reviews})` : ""}`, url: link("/admin?tab=review") }, { text: `🏢 Tashkilotlar${c?.orgs ? ` (${c.orgs})` : ""}`, url: link("/admin?tab=moderation") }],
    [{ text: `🚩 Shikoyatlar${c?.reports ? ` (${c.reports})` : ""}`, url: link("/admin?tab=moderation&sub=reports") }, { text: `🛒 Do‘kon${c?.orders ? ` (${c.orders})` : ""}`, url: link("/admin?tab=shop") }],
    [{ text: "👥 Foydalanuvchilar", url: link("/admin?tab=users") }, { text: "📣 Xabarlar", url: link("/admin?tab=comms") }],
    [{ text: "🎨 Kartalar", web_app: { url: link("/tg/cards") } }, { text: "🔄 Yangilash", callback_data: "ad:sum" }],
  ] };
}

/** /admin, /holat. Returns true when the text was an admin-panel command. */
export async function handleAdminCommand(chatId: number, text: string): Promise<boolean> {
  if (text !== "/admin" && text !== "/holat") return false;
  if (!adminReady()) return false;
  const db = adminDb();
  if (!(await isAdminChat(db, chatId))) return false;
  const c = await adminCounts(db);
  await tg("sendMessage", { chat_id: chatId, text: summaryText(c), parse_mode: "HTML", reply_markup: adminMenu(c) });
  return true;
}
export async function handleAdminCallback(cb: { id: string; from?: { id: number }; data?: string; message?: { chat?: { id: number }; message_id?: number } }): Promise<boolean> {
  if (cb.data !== "ad:sum") return false;
  const chat = cb.message?.chat?.id;
  if (!adminReady() || !chat || !cb.from || !(await isAdminChat(adminDb(), cb.from.id))) { await tg("answerCallbackQuery", { callback_query_id: cb.id, text: "Ruxsat yo‘q" }); return true; }
  const c = await adminCounts(adminDb());
  await tg("editMessageText", { chat_id: chat, message_id: cb.message?.message_id, text: summaryText(c) + `\n\n🕘 ${new Date(Date.now() + 5 * 3_600_000).toISOString().slice(11, 16)} holatiga ko‘ra`, parse_mode: "HTML", reply_markup: adminMenu(c) });
  await tg("answerCallbackQuery", { callback_query_id: cb.id, text: "Yangilandi" });
  return true;
}

/* ───────────── the cron's part ───────────── */
interface Watch { seen?: Counts; heartbeat?: string; morning?: string; queueAt?: string; errorsAt?: string }
const hourTashkent = (now: number) => new Date(now + 5 * 3_600_000).getUTCHours();
const quiet = (now: number) => { const h = hourTashkent(now); return h >= 22 || h < 7; };

async function tell(chats: number[], now: number, text: string, markup: object, loud = false) {
  for (const chat of chats) await tg("sendMessage", { chat_id: chat, text, parse_mode: "HTML", reply_markup: markup, disable_notification: !loud && quiet(now) });
}

export async function runAdminWatch(db: Firestore, now = Date.now()): Promise<{ sent: number }> {
  const ref = db.doc("channelState/watch");
  const w = ((await ref.get()).data() as Watch | undefined) ?? {};
  const next: Watch = { ...w, heartbeat: new Date(now).toISOString() };
  const chats = await adminChats(db);
  let sent = 0;
  try {
    const c = await adminCounts(db);
    if (chats.length) {
      const was = w.seen;
      const news: string[] = [];
      if (was) {
        if (c.orgs > was.orgs) news.push(`🏢 Yangi tashkilot tasdiqni kutmoqda (${c.orgs})`);
        if (c.reports > was.reports) news.push(`🚩 Yangi shikoyat (${c.reports} ta ochiq)`);
        if (c.orders > was.orders) news.push(`🛒 Yangi buyurtma (${c.orders} ta ochiq)`);
      }
      if (c.reviews >= 10 && now - Date.parse(w.queueAt ?? "1970-01-01") > 6 * 3_600_000) { news.push(`🔎 Tekshiruv navbati uzaydi: ${c.reviews} ta ish kutmoqda`); next.queueAt = new Date(now).toISOString(); }
      if (news.length) { await tell(chats, now, `🔔 <b>WORFIX</b>\n\n${news.join("\n")}`, adminMenu(c)); sent++; }

      // new app errors since the last look (the same error is counted once, see v12)
      const errs = (await db.collection("clientErrors").where("lastAt", ">=", w.errorsAt ?? new Date(now - 30 * 60_000).toISOString()).limit(5).get()).docs.map((d) => d.data() as { message?: string; path?: string; count?: number });
      next.errorsAt = new Date(now).toISOString();
      if (errs.length) { await tell(chats, now, `⚠️ <b>Ilovada xato</b>\n\n${errs.slice(0, 3).map((e) => `• ${String(e.message ?? "").slice(0, 120).replace(/[<>&]/g, "")} (${e.path ?? "?"}, ${e.count ?? 1}×)`).join("\n")}`, { inline_keyboard: [[{ text: "Xatolar ro‘yxati", url: link("/admin?tab=moderation&sub=errors") }]] }); sent++; }

      // a short morning summary at 09:00 Tashkent
      const day = new Date(now + 5 * 3_600_000).toISOString().slice(0, 10);
      if (hourTashkent(now) === 9 && w.morning !== day) { next.morning = day; await tell(chats, now, `☀️ <b>Xayrli tong!</b>\n\n${summaryText(c)}`, adminMenu(c), true); sent++; }
    }
    next.seen = c;
  } catch (e) { console.error("[admin-watch]", (e as Error).message); }
  await ref.set(next);
  return { sent };
}

/** For /health: when the cron last ran, in minutes (null: never). */
export async function heartbeatAgeMin(db: Firestore, now = Date.now()): Promise<number | null> {
  const h = ((await db.doc("channelState/watch").get()).data() as Watch | undefined)?.heartbeat;
  return h ? Math.round((now - Date.parse(h)) / 60_000) : null;
}
