/**
 * Sign in with Telegram (the official Login Widget / oauth.telegram.org redirect).
 *
 *  GET  /.netlify/functions/telegram-config  → { botId, bot } (public: the bot id is the number before ":" in the token)
 *  POST /.netlify/functions/telegram-login   { id, first_name, last_name?, username?, photo_url?, auth_date, hash }
 *       → { token } : a Firebase custom token for signInWithCustomToken
 *
 * The data is proven by Telegram itself: hash = HMAC-SHA256(data_check_string, SHA256(bot_token)).
 * The account it opens: the user who already linked this Telegram (telegramId / telegramChatId), else a new
 * volunteer profile "tg<id>" created here (the rules keep telegramId server-only).
 * Needs TELEGRAM_BOT_TOKEN and FIREBASE_SERVICE_ACCOUNT; the bot's domain set in @BotFather (/setdomain worfix.uz).
 */
import { adminAccount, adminDb, adminReady, notConfigured, tooMany } from "./admin";
import { createCustomToken } from "./firestore-rest";

const json = (o: unknown, status = 200) => Response.json(o, { status, headers: { "cache-control": "no-store" } });
const TOKEN = () => (process.env.TELEGRAM_BOT_TOKEN ?? "").trim();
const ipOf = (req: Request) => req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for") ?? "?";

export interface TelegramAuth {
  id: number | string; first_name?: string; last_name?: string; username?: string; photo_url?: string; auth_date: number | string; hash: string;
}

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");

/** True when `data` was signed by the bot with `token` and is at most `maxAgeSec` old. */
export async function checkTelegramAuth(data: TelegramAuth, token: string, now = Date.now(), maxAgeSec = 86400): Promise<boolean> {
  if (!token || !data || typeof data.hash !== "string" || !/^[a-f0-9]{64}$/.test(data.hash)) return false;
  const age = now / 1000 - Number(data.auth_date);
  if (!Number.isFinite(age) || age > maxAgeSec || age < -300) return false;
  const check = Object.keys(data)
    .filter((k) => k !== "hash" && (data as unknown as Record<string, unknown>)[k] !== undefined && (data as unknown as Record<string, unknown>)[k] !== null)
    .sort()
    .map((k) => `${k}=${(data as unknown as Record<string, unknown>)[k]}`)
    .join("\n");
  const enc = new TextEncoder();
  const secret = await crypto.subtle.digest("SHA-256", enc.encode(token));
  const key = await crypto.subtle.importKey("raw", secret, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = hex(await crypto.subtle.sign("HMAC", key, enc.encode(check)));
  // constant-time compare
  let diff = sig.length ^ data.hash.length;
  for (let i = 0; i < sig.length; i++) diff |= sig.charCodeAt(i) ^ data.hash.charCodeAt(i % data.hash.length);
  return diff === 0;
}

/** A username from the Telegram one (or the name): 3–20 letters, digits, "_", starting with a letter. */
export function usernameFrom(d: Pick<TelegramAuth, "username" | "first_name" | "id">) {
  const raw = (d.username || d.first_name || "").toLowerCase().replace(/[^a-z0-9_]/g, "").replace(/^[0-9_]+/, "").slice(0, 18);
  return raw.length >= 3 ? raw : `user${String(d.id).slice(-6)}`;
}

export async function handleTelegramConfig(): Promise<Response> {
  const t = TOKEN();
  if (!t) return json({ error: "tg.off" }, 503);
  return json({ botId: Number(t.split(":")[0]) || null, bot: process.env.TELEGRAM_BOT_NAME ?? "worfix_bot" });
}

export async function handleTelegramLogin(req: Request): Promise<Response> {
  if (!adminReady() || !adminAccount()) return notConfigured();
  if (!TOKEN()) return json({ error: "tg.off" }, 503);
  if (tooMany(`tglogin:${ipOf(req)}`, 12)) return json({ error: "e.tooMany" }, 429);
  const body = (await req.json().catch(() => null)) as (TelegramAuth & { lang?: string }) | null;
  if (!body) return json({ error: "e.badLogin" }, 400);
  const { lang, ...data } = body;
  if (!(await checkTelegramAuth(data, TOKEN()))) return json({ error: "e.tgBad" }, 403);

  const db = adminDb();
  const tgId = String(data.id);
  const chatId = Number(data.id);
  let uid: string | null = null;
  // 1) an account that already linked this Telegram
  for (const q of [db.collection("users").where("telegramId", "==", tgId), db.collection("users").where("telegramChatId", "==", chatId)]) {
    const snap = await q.limit(1).get();
    if (snap.docs[0]) { uid = snap.docs[0].id; break; }
  }
  let created = false;
  if (uid) {
    const u = (await db.doc(`users/${uid}`).get()).data() as { status?: string; telegramId?: string | null } | undefined;
    if (u?.status === "suspended") return json({ error: "e.suspended" }, 403);
    if (u && u.status !== "active") return json({ error: "e.badLogin" }, 403);
    const patch: Record<string, unknown> = { lastLogin: new Date().toISOString() };
    if (!u?.telegramId) patch.telegramId = tgId;
    await db.doc(`users/${uid}`).update(patch);
  } else {
    // 2) a new volunteer
    uid = `tg${tgId}`;
    const existing = (await db.doc(`users/${uid}`).get()).data();
    if (!existing) {
      const base = usernameFrom(data);
      let username = base;
      for (let i = 0; i < 6; i++) {
        const taken = await db.collection("users").where("username", "==", username).limit(1).get();
        if (taken.docs.length === 0) break;
        username = `${base.slice(0, 16)}${Math.floor(100 + Math.random() * 9000)}`;
      }
      const t = new Date().toISOString();
      const fullName = [data.first_name, data.last_name].filter(Boolean).join(" ").trim().slice(0, 80) || username;
      await db.doc(`users/${uid}`).set({
        id: uid, email: "", emailVerified: false, fullName, username,
        avatar: null, bio: "", country: "", province: "", city: "", feedVisible: true, languages: [], skills: [], interests: [], level: 1, xp: 0,
        points: 0, trustScore: 50, reputation: 0, streak: 0, lastApprovedDay: null, totalVolunteerHours: 0, totalImpact: 0, impact: {},
        onboarded: false, organizationId: null, role: "volunteer", status: "active", createdAt: t, updatedAt: t,
        lastLogin: t, language: lang === "ru" || lang === "en" ? lang : "uz", privacy: "public", phone: "", birthYear: null,
        telegramId: tgId, telegramChatId: chatId, source: "telegram",
      });
      created = true;
    }
  }
  const token = await createCustomToken(adminAccount()!, uid);
  return json({ token, created });
}
