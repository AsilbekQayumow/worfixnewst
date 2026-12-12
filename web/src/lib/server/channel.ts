/**
 * The official Telegram channel, run by the same bot as the notifications.
 *
 * Every post is a DRAFT (`channelDrafts/<id>`). By default a draft goes to the admins' Telegram with "Post" and
 * "Skip" buttons, so nothing reaches the channel without a tap. TELEGRAM_CHANNEL_AUTO=1 posts the safe kinds
 * (new mission, last places, weekly numbers, poll, tip) at once; results and volunteer spotlights, which show people,
 * ALWAYS wait for an admin.
 *
 * Kinds: m_ new mission · r_ last places (24 h before) · res_ result with an album · w_ weekly numbers ·
 * p_ poll · tip_ advice · v_ volunteer of the week.
 *
 * People: a name or a volunteer's photo appears only if the volunteer agreed in Settings (`channelOk`), is an adult,
 * and (for a result) the organization allowed it on the mission (`channelOk`). Everything else is totals.
 *
 * Pictures: the organization's cover photo if there is one, else an AI illustration (Gemini image model; no text, no
 * faces), else a branded card from /channel/*.jpg. Telegram's file_id is kept so a picture is uploaded once.
 *
 * Needs: TELEGRAM_BOT_TOKEN, TELEGRAM_CHANNEL_ID (@name or -100…), the bot an admin of the channel with "Post
 * messages", and at least one admin who linked Telegram in Settings. Optional: GEMINI_API_KEY (text and pictures),
 * TELEGRAM_CHANNEL_AI_IMAGES=1 (AI pictures; off by default, the branded cards are used), TELEGRAM_CHANNEL_AUTO=1.
 */
import cards from "./channel-cards.json";
import type { Firestore } from "./firestore-rest";
import { aggregateStats } from "../domain/stats";
import type { Mission, Submission, UserProfile } from "../domain/types";
import { gemini } from "../ai/server";
import { adminDb, adminReady } from "./admin";

const TOKEN = () => process.env.TELEGRAM_BOT_TOKEN ?? "";
export const CHANNEL = () => (process.env.TELEGRAM_CHANNEL_ID ?? "").trim();
export const SITE = () => process.env.SITE_URL || "https://worfix.site";
export const channelReady = () => Boolean(TOKEN() && CHANNEL());

type TgReply = { ok?: boolean; result?: any; description?: string }; // eslint-disable-line @typescript-eslint/no-explicit-any
export async function tg(method: string, body: Record<string, unknown>): Promise<TgReply | null> {
  const r = await fetch(`https://api.telegram.org/bot${TOKEN()}/${method}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  return r ? ((await r.json().catch(() => null)) as TgReply | null) : null;
}
export async function tgForm(method: string, form: FormData): Promise<TgReply | null> {
  const r = await fetch(`https://api.telegram.org/bot${TOKEN()}/${method}`, { method: "POST", body: form }).catch(() => null);
  return r ? ((await r.json().catch(() => null)) as TgReply | null) : null;
}

export type DraftKind = "mission" | "reminder" | "result" | "weekly" | "poll" | "tip" | "spotlight" | "test";
export interface Draft {
  id: string;
  kind: DraftKind;
  text: string;
  link: string | null;
  button: string;
  /** "/channel/x.jpg" on the site, or a JPEG data URL (the mission's own cover photo): the sure fallback. */
  photo?: string | null;
  /** Telegram file_id once the picture has been uploaded. */
  photoId?: string;
  /** What to ask the image model for; cleared after the first try. */
  aiPrompt?: string;
  /** Telegram file_ids of an album (a result). */
  album?: string[];
  poll?: { question: string; options: string[] };
  status: "pending" | "sent" | "posted" | "skipped";
  createdAt: string;
  postedAt?: string | null;
}
/** In memory only: the bytes of an album's pictures until they have been uploaded once. */
type Live = Draft & { albumData?: string[] };

/* ───────────── text helpers ───────────── */
const MONTHS = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"];
/** "14 dekabr, 09:30" in Tashkent time (UTC+5, no daylight saving). */
export function uzDate(iso: string) {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "";
  const d = new Date(t + 5 * 3_600_000);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}, ${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
}
const clip = (s: string, n: number) => { const t = s.replace(/\s+/g, " ").trim(); return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t; };
const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const CAT_EMOJI: Record<string, string> = { environment: "🌿", community: "🤝", animals: "🐾", education: "📚", water: "💧", recycling: "♻️" };
const OPENERS = ["✨ Yangi missiya sizni kutmoqda!", "🚀 Yangi imkoniyat: birga yaxshilik qilamiz!", "🌟 Shahrimiz uchun bir soat ajrating!", "💚 Yangi missiya: qo‘shiling, farq qiling!", "🙌 Jamoaga qo‘shiling: yangi missiya ochildi!"];
const opener = (seed: string) => { let h = 3; for (const c of seed) h = (h * 33 + c.charCodeAt(0)) >>> 0; return OPENERS[h % OPENERS.length]; };
const CAT_UZ: Record<string, string> = { environment: "Tabiat", community: "Mahalla", animals: "Hayvonlar", education: "Ta’lim", water: "Suv", recycling: "Qayta ishlash" };
const CAT_TAG: Record<string, string> = { environment: "#tabiat", community: "#mahalla", animals: "#hayvonlar", education: "#talim", water: "#suv", recycling: "#qayta_ishlash" };
const CAT_SCENE: Record<string, string> = {
  environment: "volunteers planting young trees and picking up litter in a sunny city park",
  community: "neighbors helping each other in a mahalla courtyard: repairing a bench, painting a fence, planting flowers",
  animals: "volunteers caring for shelter dogs and cats with food bowls and blankets",
  education: "volunteers teaching children with books and a small blackboard outdoors",
  water: "volunteers cleaning the bank of a canal with nets and bags, clear water",
  recycling: "volunteers sorting waste into colored recycling bins in a neighborhood",
};
const UNIT_UZ: Record<string, string> = { "@kg": "kg chiqindi yig‘ildi", "@trees": "ta daraxt ekildi", "@m2": "m² joy tozalandi", "@bags": "qop chiqindi yig‘ildi", "@books": "ta kitob", "@animals": "ta hayvonga yordam berildi" };
const CAPTION_MAX = 1000;
const num = (n: number) => Math.round(n).toLocaleString("en-US").replace(/,/g, " ");

/** The link with a tag, so the admin sees which post brought which sign-ups. */
export const linkUrl = (d: Pick<Draft, "id" | "link">) => (d.link ? `${SITE()}${d.link}${d.link.includes("?") ? "&" : "?"}utm_source=telegram&utm_medium=channel&utm_campaign=${encodeURIComponent(d.id)}` : null);

/** A caption from a head, an optional quoted description and a tail, trimmed so the whole fits a photo caption. */
function fitCaption(head: string[], quote: string, tail: string[]) {
  const base = [...head, ""].join("\n") + tail.join("\n");
  const room = CAPTION_MAX - base.length - 40;
  const q = quote && room > 80 ? `<blockquote>${esc(clip(quote, Math.min(320, room)))}</blockquote>` : "";
  return [...head, ...(q ? [q, ""] : [""]), ...tail].join("\n");
}

/** One short, warm sentence from the AI, built only from the facts given; null when the AI is off or slow. */
async function hook(kind: string, facts: string): Promise<string | null> {
  try {
    const { data } = await gemini({
      system: "You write one short, warm sentence (max 18 words) in Uzbek (Latin script) for a volunteering Telegram channel. Use only the facts given, invent nothing, no hashtags, no emoji, no exclamation marks.",
      parts: [{ text: `${kind}: ${facts}` }],
      schema: { type: "object", properties: { line: { type: "string" } }, required: ["line"] },
      temperature: 0.6, deadline: Date.now() + 9_000,
    });
    const line = String((data as { line?: unknown })?.line ?? "").trim();
    return line && line.length <= 160 ? line : null;
  } catch { return null; }
}

/* ───────────── AI pictures ───────────── */
let lastImageError = "";
export const imageProblem = () => lastImageError;
const artPrompt = (scene: string) =>
  `Flat vector illustration, wide 16:9 composition, calm green palette (deep green #086B2E to fresh lime #4DAA27) with soft off-white and a warm yellow accent, clean friendly shapes, optimistic mood. Absolutely no text, no letters, no numbers, no logos, no watermarks, and no realistic faces (use simple faceless figures). Scene: ${scene}`;

type Img = { bytes: Uint8Array; mime: string };
type AiBinding = { run(model: string, input: Record<string, unknown>): Promise<unknown> };
const aiBinding = () => (globalThis as { __worfixAI?: AiBinding }).__worfixAI;
const unb64 = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

/** Cloudflare Workers AI, FLUX.1 schnell: free daily allowance, no key (the "AI" binding in wrangler.jsonc). */
async function fluxImage(prompt: string): Promise<{ img: Img | null; err: string }> {
  const ai = aiBinding();
  if (!ai) return { img: null, err: "FLUX: AI binding yo‘q" };
  try {
    const out = await Promise.race([
      ai.run("@cf/black-forest-labs/flux-1-schnell", { prompt: prompt.replace(/Absolutely no[^.]*\./, "").slice(0, 1800), steps: 4 }),
      new Promise<never>((_, rej) => setTimeout(() => rej(new Error("vaqt tugadi")), 45_000)),
    ]);
    const b64 = (out as { image?: string } | null)?.image;
    return b64 ? { img: { bytes: unb64(b64), mime: "image/jpeg" }, err: "" } : { img: null, err: "FLUX: rasm qaytmadi" };
  } catch (e) { return { img: null, err: `FLUX: ${e instanceof Error ? e.message.slice(0, 140) : "xato"}` }; }
}

async function geminiImage(prompt: string): Promise<{ img: Img | null; err: string }> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return { img: null, err: "Gemini: kalit yo‘q" };
  let err = "";
  for (const model of ["gemini-2.5-flash-image", "gemini-2.5-flash-image-preview"]) {
    for (const withRatio of [true, false]) {
      try {
        const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": key }, signal: AbortSignal.timeout(45_000),
          body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseModalities: ["IMAGE"], ...(withRatio ? { imageConfig: { aspectRatio: "16:9" } } : {}) } }),
        });
        const j = (await r.json().catch(() => null)) as { error?: { message?: string }; candidates?: { content?: { parts?: { inlineData?: { data?: string } }[] } }[] } | null;
        if (!r.ok) { err = `Gemini ${model}: ${r.status} ${(j?.error?.message ?? "").slice(0, 120)}`; if (r.status === 400 && withRatio) continue; break; }
        const b64 = j?.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData?.data;
        if (b64) return { img: { bytes: unb64(b64), mime: "image/png" }, err: "" };
        err = `Gemini ${model}: rasm qaytmadi`; break;
      } catch (e) { err = `Gemini ${model}: ${e instanceof Error ? e.message : "xato"}`; break; }
    }
  }
  return { img: null, err };
}

/** FLUX first (free), Gemini as the second source; null means "use a branded card". */
export async function genImage(prompt: string): Promise<Img | null> {
  if (process.env.TELEGRAM_CHANNEL_AI_IMAGES !== "1") { lastImageError = "AI rasmlar o‘chirilgan"; return null; }
  const f = await fluxImage(prompt);
  if (f.img) { lastImageError = ""; return f.img; }
  const g = await geminiImage(prompt);
  if (g.img) { lastImageError = ""; return g.img; }
  lastImageError = `${f.err}; ${g.err}`;
  return null;
}

/* ───────────── drafts ───────────── */
const stamp = () => new Date().toISOString();
/** Branded fallback cards: public/channel/<pool>-<n>.jpg, drawn by scripts/channel-cards.mjs. The seed picks one, so a feed varies. */
const POOLS = (cards as { pools: Record<string, unknown[]> }).pools;
export function pickCard(pool: string, seed: string): string {
  const n = POOLS[pool]?.length ?? 0;
  if (!n) return "/channel/generic.jpg";
  let h = 7; for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return `/channel/${pool}-${(h % n) + 1}.jpg`;
}
const staticCard = (cat: string | undefined, seed: string) => (cat && POOLS[cat] && CAT_UZ[cat] ? pickCard(cat, seed) : "/channel/generic.jpg");
const coverOf = (m: Mission) => (typeof m.cover === "string" && m.cover.startsWith("data:image/jpeg") ? m.cover : null);

export async function missionDraft(m: Mission): Promise<Draft> {
  const left = Math.max(0, m.capacity - m.participantsCount);
  const intro = await hook("New mission", `${m.title}; ${m.location}; ${clip(m.description, 200)}`);
  const hours = m.duration >= 60 ? `${Math.round((m.duration / 60) * 10) / 10} soat` : `${m.duration} daqiqa`;
  const head = [
    `${opener(m.id)}`, `${CAT_EMOJI[m.category] ?? "🌿"} <b>${esc(CAT_UZ[m.category] ?? "Missiya")}</b>`, "",
    `🔥 <b>${esc(clip(m.title, 120))}</b>`,
    ...(intro ? ["", `💬 <i>${esc(intro)}</i>`] : []), "",
    `📍 <b>Qayerda:</b> ${esc(clip(m.location, 100))}`,
    `🗓 <b>Qachon:</b> ${uzDate(m.date)}`,
    `⏱ <b>Davomiyligi:</b> ${hours}`,
    `👥 <b>Joylar:</b> ${left} ta bo‘sh (${m.participantsCount}/${m.capacity})${left > 0 && left <= 5 ? " 🔥 tez band bo‘ladi!" : ""}`,
    `🎁 <b>Mukofot:</b> +${m.rewardXP} XP ⭐ · +${m.rewardPoints} Fixcoin 🪙`,
    "📸 Surat va GPS bilan tasdiqlanadi ✅",
  ];
  const tail = ["👇 Qo‘shilish uchun pastdagi tugmani bosing", "💪 Birgalikda kuchlimiz!", "", `${CAT_TAG[m.category] ?? "#ko_ngillilik"} #worfix #ko_ngillilik`];
  const cover = coverOf(m);
  return {
    id: `m_${m.id}`, kind: "mission", text: fitCaption(head, m.description, tail), link: `/missions/${m.id}`, button: "Qo‘shilish",
    photo: cover ?? staticCard(m.category, m.id), ...(cover ? {} : { aiPrompt: artPrompt(`${CAT_SCENE[m.category] ?? CAT_SCENE.environment}; theme: ${clip(m.title, 80)}`) }),
    status: "pending", createdAt: stamp(),
  };
}

/** 24 hours before: "only N places left". */
export function reminderDraft(m: Mission): Draft {
  const left = Math.max(0, m.capacity - m.participantsCount);
  const head = [
    `⏰ <b>Ertaga missiya: faqat ${left} ta joy qoldi!</b>`, "",
    `<b>${esc(clip(m.title, 120))}</b>`, "",
    `📍 ${esc(clip(m.location, 100))}`,
    `🗓 ${uzDate(m.date)}`,
    `👥 ${m.participantsCount}/${m.capacity} joy band`,
    `🎯 +${m.rewardXP} XP · +${m.rewardPoints} Fixcoin`,
  ];
  const tail = ["👉 Joyingizni hoziroq band qiling", "", `${CAT_TAG[m.category] ?? "#ko_ngillilik"} #worfix`];
  const cover = coverOf(m);
  return {
    id: `r_${m.id}`, kind: "reminder", text: fitCaption(head, "", tail), link: `/missions/${m.id}`, button: "Joyni band qilish",
    photo: cover ?? pickCard("reminder", m.id), ...(cover ? {} : { aiPrompt: artPrompt(`${CAT_SCENE[m.category] ?? CAT_SCENE.environment}; the evening before, a clock and a few empty chairs waiting for volunteers`) }),
    status: "pending", createdAt: stamp(),
  };
}

const isAdult = (u: Pick<UserProfile, "birthYear">, now: number) => Boolean(u.birthYear) && new Date(now).getUTCFullYear() - (u.birthYear as number) >= 18;

/** After the mission: totals, and an album of photos from volunteers who agreed (adults only). null when it has no results or no permission. */
export async function resultDraft(db: Firestore, m: Mission, now = Date.now()): Promise<Live | null> {
  if (!m.channelOk) return null;
  const subs = (await db.collection("submissions").where("missionId", "==", m.id).get()).docs.map((x) => x.data() as Submission).filter((s) => s.verificationStatus === "approved");
  if (subs.length < 3) return null;
  const people = new Set(subs.map((s) => s.userId));
  let hours = 0; const impact: Record<string, number> = {};
  for (const s of subs) {
    hours += s.grant?.hours ?? m.duration / 60;
    const got = s.grant?.impact && Object.keys(s.grant.impact).length ? s.grant.impact : Object.fromEntries((m.impactMetrics ?? []).map((x) => [x.label, x.amountPerVolunteer]));
    for (const [k, v] of Object.entries(got)) impact[k] = (impact[k] ?? 0) + v;
  }
  const agreed = new Set((await db.collection("users").where("channelOk", "==", true).get()).docs.map((x) => ({ id: x.id, u: x.data() as UserProfile })).filter((x) => x.u.status === "active" && isAdult(x.u, now)).map((x) => x.id));
  const albumData = subs.filter((s) => agreed.has(s.userId)).map((s) => s.images[s.images.length - 1]?.dataUrl).filter((u): u is string => typeof u === "string" && /^data:image\/(jpeg|png|webp);base64,/.test(u) && u.length < 1_200_000).slice(0, 5);
  const intro = await hook("Mission finished", `${m.title}; ${people.size} volunteers; ${Math.round(hours)} hours`);
  const lines = Object.entries(impact).filter(([, v]) => v > 0).slice(0, 3).map(([k, v]) => `🌱 ${num(v)} ${UNIT_UZ[k] ?? k}`);
  const d: Live = {
    id: `res_${m.id}`, kind: "result", link: "/missions", button: "Yangi missiyalar", photo: pickCard("result", m.id), albumData: albumData.length ? albumData : undefined,
    text: "", status: "pending", createdAt: stamp(),
  };
  const head = [
    `✅ <b>Missiya yakunlandi</b> · ${esc(CAT_UZ[m.category] ?? "")}`, "", `<b>${esc(clip(m.title, 120))}</b>`,
    ...(intro ? ["", `<i>${esc(intro)}</i>`] : []), "",
    `🙌 ${people.size} ta ko‘ngilli · ⏱ ${Math.round(hours)} soat`, ...lines,
  ];
  const tail = ["Hammaga rahmat!", `👉 <a href="${linkUrl(d)}">Yangi missiyalar</a>`, "", `${CAT_TAG[m.category] ?? "#ko_ngillilik"} #worfix #natija`];
  d.text = fitCaption(head, "", tail);
  return d;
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
  const top = [...s.regions].filter((r) => r.province && r.province !== "—").sort((a, b) => b.missions - a.missions).slice(0, 3);
  const intro = await hook("Weekly numbers", `last 30 days: ${s.month.missions} missions, ${Math.round(s.month.hours)} hours, ${s.month.people} volunteers`);
  const impact = s.total.impact.filter((x) => x.amount > 0).slice(0, 3).map((x) => `🌱 ${num(x.amount)} ${UNIT_UZ[x.label] ?? x.label}`);
  const medals = ["🥇", "🥈", "🥉"];
  const lines = [
    "📊 <b>WORFIX raqamlarda</b>", ...(intro ? ["", `<i>${esc(intro)}</i>`] : []), "",
    "<b>So‘nggi 30 kunda</b>", `✅ ${s.month.missions} ta tasdiqlangan missiya`, `⏱ ${Math.round(s.month.hours)} soat ko‘ngillilik`, `🙌 ${s.month.people} ta ko‘ngilli`, "",
    "<b>Boshlanganidan beri</b>", `✅ ${s.total.missions} missiya · ⏱ ${Math.round(s.total.hours)} soat`, `🙌 ${s.total.people} ko‘ngilli · 🏢 ${s.total.organizations} tashkilot`, ...impact,
    ...(top.length ? ["", "<b>Eng faol hududlar</b>", ...top.map((r, i) => `${medals[i]} ${esc(r.province)} — ${r.missions} missiya`)] : []),
    "", "👉 Hammasi ochiq statistikada: pastdagi tugma", "", "#worfix #statistika #ko_ngillilik",
  ];
  return {
    id: `w_${key}`, kind: "weekly", text: lines.join("\n"), link: "/stats", button: "Batafsil statistika", photo: pickCard("weekly", key),
    aiPrompt: artPrompt("young green sprouts growing out of a simple rising bar chart, a sunrise behind, symbolizing growth of community volunteering"), status: "pending", createdAt: stamp(),
  };
}

const POLLS: { question: string; options: string[] }[] = [
  { question: "Keyingi hafta qaysi yo‘nalishdagi missiyani xohlaysiz?", options: ["Tabiat", "Mahalla", "Hayvonlar", "Ta’lim", "Suv", "Qayta ishlash"] },
  { question: "Missiyaga odatda qachon borasiz?", options: ["Ish kunlari kechqurun", "Shanba ertalab", "Yakshanba ertalab", "Bayram kunlari"] },
  { question: "Missiyaga kimlar bilan borasiz?", options: ["Yolg‘iz", "Do‘stlar bilan", "Oila bilan", "Sinfdoshlar yoki jamoa bilan"] },
  { question: "WORFIX’da sizga nima ko‘proq yoqadi?", options: ["Missiyalar", "O‘yin va reyting", "Sertifikatlar", "Do‘kon va sovg‘alar"] },
];
export function pollDraft(key: string, week: number): Draft {
  const p = POLLS[((week % POLLS.length) + POLLS.length) % POLLS.length];
  return { id: `p_${key}`, kind: "poll", text: `📊 So‘rovnoma\n\n${p.question}\n${p.options.map((o) => `• ${o}`).join("\n")}`, link: null, button: "", poll: p, status: "pending", createdAt: stamp() };
}

/** One advice a week, written by the AI, checked by an admin before it goes out. null when the AI is off. */
export async function tipDraft(key: string, seen: string[]): Promise<{ draft: Draft; title: string } | null> {
  try {
    const { data } = await gemini({
      system: "You write one short tip or fact for volunteers who care about nature and their neighborhood, in Uzbek (Latin script). It must be practical and widely known and true; avoid precise statistics unless universally known. 2 to 3 sentences, at most 380 characters, friendly, no emoji, no hashtags. Pick a topic different from the ones already used. Also give a short English scene description for an illustration.",
      parts: [{ text: `Already used: ${JSON.stringify(seen.slice(-12))}. Topics: waste sorting, saving water, trees and parks, animals, clean courtyards, volunteering habits, reducing plastic.` }],
      schema: { type: "object", properties: { title: { type: "string" }, text: { type: "string" }, scene: { type: "string" } }, required: ["title", "text", "scene"] },
      temperature: 0.8, deadline: Date.now() + 15_000,
    });
    const o = data as { title?: string; text?: string; scene?: string };
    const title = clip(String(o?.title ?? ""), 60), text = clip(String(o?.text ?? ""), 400);
    if (title.length < 4 || text.length < 40) return null;
    const lines = [`💡 <b>${esc(title)}</b>`, "", esc(text), "", "👉 Bu hafta bitta missiyaga yoziling: pastdagi tugma", "", "#maslahat #worfix #ko_ngillilik"];
    return { title, draft: { id: `tip_${key}`, kind: "tip", text: lines.join("\n"), link: "/missions", button: "Missiyalarni ko‘rish", photo: pickCard(Number(key.replace(/\D/g, "")) % 2 ? "season" : "tip", key), aiPrompt: artPrompt(`${clip(String(o?.scene ?? title), 160)}; calm and simple`), status: "pending", createdAt: stamp() } };
  } catch { return null; }
}

/** The most active volunteer of the last 7 days among adults who agreed to be named. */
export async function spotlightDraft(db: Firestore, key: string, skipUser: string | null, now = Date.now()): Promise<{ draft: Draft; userId: string } | null> {
  const week = new Date(now - 7 * 86_400_000).toISOString();
  const users = new Map((await db.collection("users").where("channelOk", "==", true).get()).docs.map((x) => [x.id, x.data() as UserProfile]));
  if (!users.size) return null;
  const tally = new Map<string, { n: number; h: number }>();
  for (const x of (await db.collection("submissions").where("verificationStatus", "==", "approved").get()).docs) {
    const s = x.data() as Submission;
    const u = users.get(s.userId);
    if (!u || u.role !== "volunteer" || u.status !== "active" || !isAdult(u, now) || s.userId === skipUser || (s.reviewedAt ?? s.timestamp) < week) continue;
    const t = tally.get(s.userId) ?? { n: 0, h: 0 };
    t.n++; t.h += s.grant?.hours ?? 0; tally.set(s.userId, t);
  }
  const best = [...tally.entries()].sort((a, b) => b[1].n - a[1].n || b[1].h - a[1].h)[0];
  if (!best) return null;
  const u = users.get(best[0])!;
  const intro = await hook("Volunteer of the week", `${best[1].n} missions this week, level ${u.level}`);
  const lines = [
    "🌟 <b>Haftaning ko‘ngillisi</b>", "", `<b>${esc(clip(u.fullName || u.username, 60))}</b> · ${u.level}-daraja`,
    ...(intro ? ["", `<i>${esc(intro)}</i>`] : []), "",
    `✅ Bu hafta: ${best[1].n} ta missiya${best[1].h ? `, ${Math.round(best[1].h * 10) / 10} soat` : ""}`,
    `⏱ Jami: ${Math.round(u.totalVolunteerHours)} soat · ${num(u.xp)} XP`, "",
    "Rahmat sizga! Siz ham qo‘shiling:", "", "#worfix #haftaning_kongillisi",
  ];
  return { userId: best[0], draft: { id: `v_${key}`, kind: "spotlight", text: lines.join("\n"), link: "/missions", button: "Missiyalarni ko‘rish", photo: pickCard("spotlight", key), aiPrompt: artPrompt("a golden medal with a green leaf, soft confetti and light rays, celebration of a volunteer"), status: "pending", createdAt: stamp() } };
}

/* ───────────── sending ───────────── */
type Markup = { inline_keyboard: { text: string; url?: string; callback_data?: string }[][] };
const fileIdOf = (r: TgReply | null) => { const p = r?.result?.photo; return Array.isArray(p) && p.length ? (p[p.length - 1].file_id as string) : undefined; };
const bytesOf = (dataUrl: string) => Uint8Array.from(atob(dataUrl.split(",")[1] ?? ""), (c) => c.charCodeAt(0));
export const blob = (b: Uint8Array, type: string) => new Blob([b as unknown as BlobPart], { type });
const mimeOf = (dataUrl: string) => /^data:(image\/[a-z]+);/.exec(dataUrl)?.[1] ?? "image/jpeg";

/** One draft to one chat. A bad picture never blocks a post: it falls back to the next picture, then to plain text. */
async function sendDraft(chat: number | string, d: Live, markup?: Markup, toChannel = false): Promise<boolean> {
  if (d.poll) {
    // A real Telegram poll (anonymous, one answer): first a branded card with the question, then the poll to tap on.
    const q = d.poll.question.slice(0, 300), opts = d.poll.options.slice(0, 10).map((o) => o.slice(0, 100));
    const cardUrl = `${SITE()}${d.photo ?? pickCard("poll", d.id)}`;
    await tg("sendPhoto", { chat_id: chat, photo: cardUrl, caption: `📊 <b>So‘rovnoma</b>\n\n${esc(q)}\n\n👇 Pastdagi so‘rovnomada ovoz bering!\n\n#sorovnoma #worfix`, parse_mode: "HTML" });
    const ok = Boolean((await tg("sendPoll", { chat_id: chat, question: q, options: opts, is_anonymous: true, allows_multiple_answers: false }))?.ok);
    if (ok && !toChannel && markup) await tg("sendMessage", { chat_id: chat, text: "Shu so‘rovnomani kanalga joylaymizmi?", reply_markup: markup });
    return ok;
  }
  const html = { parse_mode: "HTML", ...(markup ? { reply_markup: markup } : {}) };

  // an album (a result with photos of volunteers who agreed)
  if (d.album?.length || d.albumData?.length) {
    let ok = false;
    if (d.album?.length) {
      const media = d.album.map((id, i) => ({ type: "photo", media: id, ...(i === 0 ? { caption: d.text, parse_mode: "HTML" } : {}) }));
      ok = Boolean((await tg("sendMediaGroup", { chat_id: chat, media }))?.ok);
    } else if (d.albumData && d.albumData.length >= 2) {
      const f = new FormData(); f.set("chat_id", String(chat));
      f.set("media", JSON.stringify(d.albumData.map((_, i) => ({ type: "photo", media: `attach://p${i}`, ...(i === 0 ? { caption: d.text, parse_mode: "HTML" } : {}) }))));
      d.albumData.forEach((u, i) => f.set(`p${i}`, blob(bytesOf(u), mimeOf(u)), `p${i}.jpg`));
      const r = await tgForm("sendMediaGroup", f);
      ok = Boolean(r?.ok);
      if (ok && Array.isArray(r?.result)) d.album = r!.result.map((m: { photo?: { file_id: string }[] }) => m.photo?.[m.photo.length - 1]?.file_id).filter((x: string | undefined): x is string => Boolean(x));
    } else if (d.albumData?.length === 1) {
      d.photo = d.albumData[0]; d.albumData = undefined;
    }
    if (ok) {
      if (markup) await tg("sendMessage", { chat_id: chat, text: "Shu postni joylaymizmi?", reply_markup: markup });
      return true;
    }
  }

  // one picture: its file_id, else an AI picture (once), else the cover photo / branded card
  let media: { id?: string; bytes?: Uint8Array; url?: string; mime?: string } | null = null;
  if (d.photoId) media = { id: d.photoId };
  else {
    if (d.aiPrompt) { const prompt = d.aiPrompt; d.aiPrompt = undefined; const b = await genImage(prompt); if (b) media = { bytes: b.bytes, mime: b.mime }; }
    if (!media && d.photo?.startsWith("data:")) media = { bytes: bytesOf(d.photo), mime: mimeOf(d.photo) };
    if (!media && d.photo) media = { url: d.photo.startsWith("http") ? d.photo : `${SITE()}${d.photo}` };
  }
  if (media) {
    let r: TgReply | null;
    if (media.bytes) {
      const f = new FormData();
      f.set("chat_id", String(chat)); f.set("caption", d.text); f.set("parse_mode", "HTML");
      if (markup) f.set("reply_markup", JSON.stringify(markup));
      f.set("photo", blob(media.bytes, media.mime ?? "image/jpeg"), "post.jpg");
      r = await tgForm("sendPhoto", f);
    } else r = await tg("sendPhoto", { chat_id: chat, photo: media.id ?? media.url, caption: d.text, ...html });
    if (r?.ok) { const id = fileIdOf(r); if (id) d.photoId = id; return true; }
    if (media.id) d.photoId = undefined;
  }
  return Boolean((await tg("sendMessage", { chat_id: chat, text: d.text, disable_web_page_preview: true, ...html }))?.ok);
}

async function postToChannel(d: Live) {
  const url = d.album?.length || d.albumData?.length ? null : linkUrl(d);
  return sendDraft(CHANNEL(), d, url ? { inline_keyboard: [[{ text: d.button, url }]] } : undefined, true);
}

/** What is saved: no bytes, only what a later tap needs. */
async function save(db: Firestore, d: Live, status?: Draft["status"]) {
  const { albumData: _bytes, ...rest } = d; // eslint-disable-line @typescript-eslint/no-unused-vars
  await db.doc(`channelDrafts/${d.id}`).set({ ...rest, ...(status ? { status } : {}) });
}

export async function adminChats(db: Firestore): Promise<number[]> {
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

async function askAdmins(d: Live, chats: number[]) {
  let ok = 0;
  const markup: Markup = { inline_keyboard: [[{ text: "✅ Joylash", callback_data: `ch:post:${d.id}` }, { text: "✖ O‘tkazib yuborish", callback_data: `ch:skip:${d.id}` }]] };
  for (const chat of chats) if (await sendDraft(chat, d, markup)) ok++;
  return ok > 0;
}

/** Kinds that show people always wait for an admin, even in auto mode. */
const needsAdmin = (d: Draft) => d.kind === "result" || d.kind === "spotlight";
async function dispatch(db: Firestore, d: Live, chats: number[]): Promise<Draft["status"]> {
  if (process.env.TELEGRAM_CHANNEL_AUTO === "1" && !needsAdmin(d)) {
    if (await postToChannel(d)) { d.postedAt = stamp(); await save(db, d, "posted"); return "posted"; }
    await save(db, d, "pending"); return "pending";
  }
  if (!chats.length) { if (!needsAdmin(d)) await save(db, d, "pending"); return "pending"; }
  const ok = await askAdmins(d, chats);
  await save(db, d, ok ? "sent" : "pending");
  return ok ? "sent" : "pending";
}

/* ───────────── the cron job (every 30 minutes) ───────────── */
interface State { startedAt?: string; last?: Record<string, string>; tips?: string[]; lastSpot?: string | null }
const inSlot = (now: number, dow: number, hour: number) => { const a = new Date(now); return a.getUTCDay() === dow && a.getUTCHours() === hour && a.getUTCMinutes() < 30; };
const dayKey = (now: number) => new Date(now).toISOString().slice(0, 10);
const weekNo = (now: number) => Math.floor(now / (7 * 86_400_000));

export async function runChannelJob(now = Date.now(), given?: Firestore) {
  if (!given && !adminReady()) return { skipped: "not configured" };
  if (!channelReady()) return { skipped: "channel not set" };
  const db = given ?? adminDb();
  const stateRef = db.doc("channelState/main");
  const state = ((await stateRef.get()).data() as State | undefined) ?? {};
  if (!state.startedAt) { await stateRef.set({ startedAt: new Date(now).toISOString() }); return { started: true }; }

  const chats = await adminChats(db);
  const known = new Map((await db.collection("channelDrafts").get()).docs.map((x) => [x.id, x.data() as Draft]));
  const next: State = { ...state, last: { ...(state.last ?? {}) } };
  let created = 0, dispatched = 0;
  const run = async (d: Live) => { known.set(d.id, d); created++; if ((await dispatch(db, d, chats)) !== "pending") dispatched++; };
  const published = (await db.collection("missions").where("status", "in", ["published", "closed"]).get()).docs.map((x) => x.data() as Mission)
    .filter((m) => !m.isDemo && m.source !== "agent" && !m.organizationId.startsWith("agent"));

  // 1) a new mission
  for (const m of published.filter((x) => x.status === "published" && (x.publishedAt ?? x.createdAt) >= state.startedAt! && Date.parse(x.date) > now && !known.has(`m_${x.id}`)).slice(0, 5)) await run(await missionDraft(m));

  // 2) the last places, within 24 hours of the start (not right after the first post)
  for (const m of published.filter((x) => x.status === "published" && !known.has(`r_${x.id}`)).slice(0, 40)) {
    const ms = Date.parse(m.date) - now, left = m.capacity - m.participantsCount;
    const first = known.get(`m_${m.id}`);
    if (ms <= 0 || ms > 24 * 3_600_000 || left < 1 || left > Math.max(5, Math.floor(m.capacity / 2))) continue;
    if (first && Date.parse(first.createdAt) > now - 6 * 3_600_000) continue;
    await run(reminderDraft(m));
  }

  // 3) a result with an album: needs an admin to look at it, so only when one has Telegram linked
  if (chats.length) {
    for (const m of published.filter((x) => x.channelOk && !known.has(`res_${x.id}`) && (x.status === "closed" || Date.parse(x.deadline) < now - 86_400_000) && Date.parse(x.date) < now && (x.updatedAt ?? x.createdAt) >= state.startedAt!).slice(0, 2)) {
      const d = await resultDraft(db, m, now);
      if (d) await run(d);
      else { const skip: Draft = { id: `res_${m.id}`, kind: "result", text: "", link: null, button: "", status: "skipped", createdAt: stamp() }; known.set(skip.id, skip); await db.doc(`channelDrafts/${skip.id}`).set(skip); }
    }
  }

  // weekly slots (Tashkent = UTC+5): Mon 09:00 numbers, Wed 10:00 poll, Fri 10:00 tip, Sun 18:00 volunteer of the week
  const key = dayKey(now);
  if (inSlot(now, 1, 4) && next.last!.weekly !== key) { next.last!.weekly = key; await run(await weeklyDraft(db, key)); }
  if (inSlot(now, 3, 5) && next.last!.poll !== key) { next.last!.poll = key; await run(pollDraft(key, weekNo(now))); }
  if (inSlot(now, 5, 5) && next.last!.tip !== key) {
    next.last!.tip = key;
    const t = await tipDraft(key, state.tips ?? []);
    if (t) { next.tips = [...(state.tips ?? []), t.title].slice(-30); await run(t.draft); }
  }
  if (inSlot(now, 0, 13) && next.last!.spot !== key && chats.length) {
    next.last!.spot = key;
    const s = await spotlightDraft(db, key, state.lastSpot ?? null, now);
    if (s) { next.lastSpot = s.userId; await run(s.draft); }
  }
  await stateRef.set(next);

  // drafts that waited because no admin had Telegram linked yet
  for (const d of [...known.values()].filter((x) => x.status === "pending" && x.kind !== "test" && x.text).slice(0, 5)) {
    if (!chats.length && process.env.TELEGRAM_CHANNEL_AUTO !== "1") break;
    if ((await dispatch(db, d, chats)) !== "pending") dispatched++;
  }
  return { created, dispatched, admins: chats.length };
}

/* ───────────── what the bot does with the admin's taps and commands ───────────── */
export async function isAdminChat(db: Firestore, chatId: number) {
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
  const done = async (note: string) => {
    await answer(note);
    if (cb.message?.message_id) await tg("editMessageReplyMarkup", { chat_id: chat, message_id: cb.message.message_id, reply_markup: { inline_keyboard: [] } });
    await tg("sendMessage", { chat_id: chat, text: note });
  };
  if (d.status === "posted" || d.status === "skipped") { await answer(d.status === "posted" ? "Allaqachon joylangan" : "Allaqachon o‘tkazib yuborilgan"); return true; }
  if (m[1] === "skip") { await ref.set({ ...d, status: "skipped" }); await done("O‘tkazib yuborildi."); return true; }
  if (await postToChannel(d)) { await ref.set({ ...d, status: "posted", postedAt: stamp() }); await done("Kanalga joylandi."); }
  else await answer("Joylab bo‘lmadi: bot kanalda admin ekanini va TELEGRAM_CHANNEL_ID ni tekshiring");
  return true;
}

/** Admin-only chat commands. */
const COMMANDS = ["/kanal", "/hafta", "/namuna", "/maslahat", "/sorov", "/panel", "/kartalar"];
export async function handleChannelCommand(chatId: number, text: string) {
  if (!COMMANDS.includes(text)) return false;
  if (!adminReady() || !(await isAdminChat(adminDb(), chatId))) return false;
  const reply = (t: string) => tg("sendMessage", { chat_id: chatId, text: t });
  if (text === "/panel" || text === "/kartalar") {
    const url = `${SITE()}/tg/cards`;
    await tg("setChatMenuButton", { chat_id: chatId, menu_button: { type: "web_app", text: "Kartalar", web_app: { url } } });
    await tg("sendMessage", { chat_id: chatId, text: "🎨 Kartochka muharriri: matn, ikonka, rasm, rang, shablon. Tayyor kartani saqlang yoki kanalga joylang.", reply_markup: { inline_keyboard: [[{ text: "🎨 Muharrirni ochish", web_app: { url } }]] } });
    if (!channelReady()) await reply("Eslatma: kanalga joylash uchun Cloudflare'da TELEGRAM_CHANNEL_ID kerak.");
    return true;
  }
  if (!channelReady()) { await reply("Kanal sozlanmagan: Cloudflare'da TELEGRAM_CHANNEL_ID ni kiriting."); return true; }
  const db = adminDb();
  const now = Date.now();
  if (text === "/namuna") {
    const sample = { id: "sample", title: "Anhor bo‘yini birga tozalaymiz", location: "Anhor kanali bo‘yi, Toshkent", date: new Date(now + 3 * 86_400_000).toISOString(), duration: 180, capacity: 30, participantsCount: 12, rewardXP: 60, rewardPoints: 20, category: "water",
      description: "Qo‘lqop va qoplarni tashkilot beradi. Kelib, 3 soat vaqtingizni bering: sohil toza bo‘ladi, sizga esa XP, Fixcoin va sertifikat qoladi." } as unknown as Mission;
    const d = await missionDraft(sample);
    await reply("Namuna post (kanalga chiqmaydi, haqiqiy ma’lumot emas).");
    await sendDraft(chatId, d, { inline_keyboard: [[{ text: d.button, url: `${SITE()}/missions` }]] });
    return true;
  }
  if (text === "/kanal") {
    const d: Live = { id: `t_${now}`, kind: "test", text: "WORFIX kanali ulandi. Bu yerda yangi missiyalar, natijalar va hafta raqamlari chiqadi.", link: null, button: "", status: "pending", createdAt: stamp() };
    await reply((await postToChannel(d)) ? "Sinov posti kanalga joylandi." : "Joylab bo‘lmadi. Bot kanalda admin ekanini (Post messages) va TELEGRAM_CHANNEL_ID to‘g‘riligini tekshiring.");
    return true;
  }
  let d: Live | null = null;
  if (text === "/hafta") d = await weeklyDraft(db, `manual_${now}`);
  else if (text === "/sorov") d = pollDraft(`manual_${now}`, weekNo(now));
  else if (text === "/maslahat") {
    const state = ((await db.doc("channelState/main").get()).data() as State | undefined) ?? {};
    const t = await tipDraft(`manual_${now}`, state.tips ?? []);
    if (!t) { await reply("Maslahat yozilmadi: GEMINI_API_KEY yo‘q yoki AI band. Birozdan keyin qayta urinib ko‘ring."); return true; }
    d = t.draft;
  }
  if (d) { await save(db, d, "pending"); await dispatch(db, d, [chatId]); }
  return true;
}
