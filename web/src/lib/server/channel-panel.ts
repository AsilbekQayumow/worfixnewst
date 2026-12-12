/**
 * The admin's card panel (a Telegram Mini App at /tg/cards): list, save, delete and post cards.
 * Who is calling is proven by Telegram itself: the Mini App sends `initData`, signed with the bot token
 * (https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app). The signed user must
 * be a WORFIX admin who linked this Telegram account in Settings. Cards live in server-only collections:
 *   channelCards/<id>        { name, docJson (the editable document as a string), thumb, w, h, createdAt, updatedAt }
 *   channelCardImages/<id>   { jpeg } (the finished picture, kept apart so each document stays under 1 MB)
 */
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import type { Firestore } from "./firestore-rest";
import { adminDb, adminReady, notConfigured, tooMany } from "./admin";
import { blob, channelReady, CHANNEL, isAdminChat, SITE, tgForm } from "./channel";

const json = (body: unknown, status = 200) => Response.json(body, { status });
const TOKEN = () => process.env.TELEGRAM_BOT_TOKEN ?? "";

export const LIMITS = { docJson: 650_000, jpeg: 850_000, thumb: 45_000, name: 60, cards: 200, caption: 1024, initAgeSec: 86_400 };

/** The Telegram user behind `initData`, or null when the signature is wrong or too old. */
export function verifyInitData(raw: string, token: string, nowSec = Math.floor(Date.now() / 1000)): { userId: number } | null {
  if (!raw || !token) return null;
  const params = new URLSearchParams(raw);
  const hash = params.get("hash");
  if (!hash || !/^[a-f0-9]{64}$/.test(hash)) return null;
  params.delete("hash");
  const check = [...params.entries()].map(([k, v]) => `${k}=${v}`).sort().join("\n");
  const secret = createHmac("sha256", "WebAppData").update(token).digest();
  const mine = createHmac("sha256", secret).update(check).digest();
  const theirs = Buffer.from(hash, "hex");
  if (mine.length !== theirs.length || !timingSafeEqual(mine, theirs)) return null;
  const at = Number(params.get("auth_date"));
  if (!at || nowSec - at > LIMITS.initAgeSec || at - nowSec > 300) return null;
  try { const u = JSON.parse(params.get("user") ?? "") as { id?: number }; return typeof u.id === "number" ? { userId: u.id } : null; } catch { return null; }
}

/** "**bold**", "__italic__", "~~strike~~" in the admin's text → Telegram HTML; everything else is escaped. */
export function captionHtml(text: string): { html: string; length: number } {
  const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const plain = text.replace(/\*\*(.+?)\*\*/g, "$1").replace(/__(.+?)__/g, "$1").replace(/~~(.+?)~~/g, "$1");
  const html = esc(text).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/__(.+?)__/g, "<i>$1</i>").replace(/~~(.+?)~~/g, "<s>$1</s>");
  return { html, length: plain.length };
}

/** A button link: a path on the site, or an https address. */
export function buttonUrl(u: string): string | null {
  const t = u.trim();
  if (t.startsWith("/") && !t.startsWith("//")) return `${SITE()}${t}`;
  return /^https:\/\/[^\s]+$/i.test(t) ? t : null;
}

const jpegOk = (s: unknown, max: number): s is string => typeof s === "string" && s.startsWith("data:image/jpeg;base64,") && s.length <= max;
function docOk(s: unknown): s is string {
  if (typeof s !== "string" || s.length > LIMITS.docJson) return false;
  try {
    const d = JSON.parse(s) as { v?: number; w?: number; h?: number; layers?: unknown[]; bg?: unknown };
    return d.v === 1 && typeof d.w === "number" && typeof d.h === "number" && d.w >= 200 && d.w <= 4000 && d.h >= 200 && d.h <= 4000 && Array.isArray(d.layers) && d.layers.length <= 120 && typeof d.bg === "object";
  } catch { return false; }
}
const stamp = () => new Date().toISOString();

interface Body { action?: string; id?: string; name?: string; docJson?: string; jpeg?: string; thumb?: string; to?: string; caption?: string; button?: { text?: string; url?: string } | null }

export async function handleChannelCards(req: Request): Promise<Response> {
  if (!adminReady() || !TOKEN()) return notConfigured();
  const who = verifyInitData(req.headers.get("x-tg-init-data") ?? "", TOKEN());
  if (!who) return json({ error: "Telegram ichidan oching (kirish tasdiqlanmadi)." }, 401);
  if (tooMany(`cards:${who.userId}`, 90)) return json({ error: "Juda tez-tez. Bir ozdan keyin urinib ko‘ring." }, 429);
  const db = adminDb();
  if (!(await isAdminChat(db, who.userId))) return json({ error: "Faqat adminlar uchun. Sozlamalar → Telegram orqali ulangan admin akkaunti kerak." }, 403);
  const b = (await req.json().catch(() => ({}))) as Body;
  return run(db, who.userId, b);
}

export async function run(db: Firestore, tgUser: number, b: Body): Promise<Response> {
  const id = typeof b.id === "string" && /^[a-z0-9]{6,32}$/.test(b.id) ? b.id : null;
  switch (b.action) {
    case "me": return json({ ok: true, channel: channelReady() });
    case "list": {
      const snap = await db.collection("channelCards").limit(LIMITS.cards).get();
      const cards = snap.docs.map((d) => { const c = d.data() as { name?: string; thumb?: string; w?: number; h?: number; updatedAt?: string }; return { id: d.id, name: c.name ?? "", thumb: c.thumb ?? "", w: c.w ?? 0, h: c.h ?? 0, updatedAt: c.updatedAt ?? "" }; });
      cards.sort((a, c) => c.updatedAt.localeCompare(a.updatedAt));
      return json({ cards });
    }
    case "get": {
      if (!id) return json({ error: "Karta topilmadi." }, 404);
      const c = (await db.doc(`channelCards/${id}`).get()).data() as { name?: string; docJson?: string } | undefined;
      if (!c?.docJson) return json({ error: "Karta topilmadi." }, 404);
      return json({ id, name: c.name ?? "", docJson: c.docJson });
    }
    case "save": {
      const name = String(b.name ?? "").trim().slice(0, LIMITS.name) || "Nomsiz karta";
      if (!docOk(b.docJson)) return json({ error: "Karta juda katta yoki buzuq. Rasmlarni kamaytiring." }, 400);
      if (!jpegOk(b.jpeg, LIMITS.jpeg) || !jpegOk(b.thumb, LIMITS.thumb)) return json({ error: "Rasm juda katta. Kichikroq o‘lchamni tanlang." }, 400);
      const d = JSON.parse(b.docJson) as { w: number; h: number };
      const now = stamp();
      let cardId = id;
      let createdAt = now;
      if (cardId) {
        const old = (await db.doc(`channelCards/${cardId}`).get()).data() as { createdAt?: string } | undefined;
        if (old) createdAt = old.createdAt ?? now; else cardId = null;
      }
      if (!cardId) {
        const n = (await db.collection("channelCards").limit(LIMITS.cards + 1).get()).size;
        if (n >= LIMITS.cards) return json({ error: `Kutubxona to‘ldi (${LIMITS.cards} ta). Keraksizlarini o‘chiring.` }, 400);
        cardId = randomUUID().replace(/-/g, "").slice(0, 12);
      }
      await db.doc(`channelCardImages/${cardId}`).set({ jpeg: b.jpeg });
      await db.doc(`channelCards/${cardId}`).set({ name, docJson: b.docJson, thumb: b.thumb, w: d.w, h: d.h, createdBy: tgUser, createdAt, updatedAt: now });
      return json({ ok: true, id: cardId });
    }
    case "delete": {
      if (!id) return json({ error: "Karta topilmadi." }, 404);
      await db.batch().delete(db.doc(`channelCards/${id}`)).delete(db.doc(`channelCardImages/${id}`)).commit();
      return json({ ok: true });
    }
    case "post": {
      const to = b.to === "channel" ? "channel" : "me";
      if (to === "channel" && !channelReady()) return json({ error: "Kanal sozlanmagan: Cloudflare'da TELEGRAM_CHANNEL_ID ni kiriting." }, 400);
      let jpeg = b.jpeg;
      if (!jpeg && id) jpeg = ((await db.doc(`channelCardImages/${id}`).get()).data() as { jpeg?: string } | undefined)?.jpeg;
      if (!jpegOk(jpeg, LIMITS.jpeg * 4)) return json({ error: "Karta rasmi topilmadi." }, 400);
      const cap = captionHtml(String(b.caption ?? "").trim());
      if (cap.length > LIMITS.caption) return json({ error: `Izoh ${cap.length} belgi: ${LIMITS.caption} dan oshmasin.` }, 400);
      let markup: { inline_keyboard: { text: string; url: string }[][] } | undefined;
      if (b.button?.text && b.button.url) {
        const url = buttonUrl(b.button.url);
        if (!url) return json({ error: "Tugma havolasi / bilan (sayt ichida) yoki https:// bilan boshlansin." }, 400);
        markup = { inline_keyboard: [[{ text: String(b.button.text).slice(0, 40), url }]] };
      }
      const bytes = Uint8Array.from(atob(jpeg.split(",")[1] ?? ""), (c) => c.charCodeAt(0));
      const f = new FormData();
      f.set("chat_id", to === "channel" ? CHANNEL() : String(tgUser));
      if (cap.html) { f.set("caption", cap.html); f.set("parse_mode", "HTML"); }
      if (markup) f.set("reply_markup", JSON.stringify(markup));
      f.set("photo", blob(bytes, "image/jpeg"), "card.jpg");
      const r = await tgForm("sendPhoto", f);
      if (!r?.ok) return json({ error: `Telegram qabul qilmadi${r?.description ? `: ${r.description}` : ""}. Bot kanalda admin ekanini tekshiring.` }, 502);
      return json({ ok: true, to });
    }
    default: return json({ error: "Noma’lum amal." }, 400);
  }
}
