/**
 * v8: the New Year season — when it runs, the countdown, and the heroes people walk the map as.
 * Times are Tashkent time (UTC+5, no daylight saving), like the rest of the game.
 */
const TZ_MS = 5 * 3_600_000;
const DAY = 86_400_000;

/** Tashkent calendar parts of a moment. */
export function tashkent(now = Date.now()) {
  const d = new Date(now + TZ_MS);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours() };
}

/**
 * v14 · proposal 18: admins set the season in the panel (siteConfig/season): automatic by dates, always on, or off.
 * The last setting seen is kept on the device, so the look is right before the first paint.
 */
export interface SeasonConfig { mode: "auto" | "on" | "off"; from: string; to: string }
export const SEASON_DEFAULT: SeasonConfig = { mode: "auto", from: "11-20", to: "01-02" };
export const SEASON_KEY = "worfix.seasonCfg";
export function seasonConfig(): SeasonConfig {
  try {
    const raw = JSON.parse(localStorage.getItem(SEASON_KEY) ?? "null") as Partial<SeasonConfig> | null;
    if (raw && ["auto", "on", "off"].includes(raw.mode ?? "") && /^\d\d-\d\d$/.test(raw.from ?? "") && /^\d\d-\d\d$/.test(raw.to ?? "")) return raw as SeasonConfig;
  } catch { /* server or private mode */ }
  return SEASON_DEFAULT;
}
/** True when month-day `md` ("12-31") falls in [from, to], a window that may cross the new year. */
export const inWindow = (md: string, from: string, to: string) => (from <= to ? md >= from && md <= to : md >= from || md <= to);

/** The season runs from 20 November to 2 January by default; from 3 January (Tashkent) the site is back to its official look. */
export function isWinter(now = Date.now(), cfg: SeasonConfig = typeof window === "undefined" ? SEASON_DEFAULT : seasonConfig()) {
  if (cfg.mode !== "auto") return cfg.mode === "on";
  const { m, d } = tashkent(now);
  return inWindow(`${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`, cfg.from, cfg.to);
}

/** The coming midnight of 1 January in Tashkent (or the one just passed, in the first days of January). */
export function newYearAt(now = Date.now()) {
  const { y, m } = tashkent(now);
  const year = m === 1 ? y : y + 1;
  return Date.UTC(year, 0, 1) - TZ_MS;
}
/** The year that starts at newYearAt(). */
export const comingYear = (now = Date.now()) => new Date(newYearAt(now) + TZ_MS).getUTCFullYear();

export interface Countdown { days: number; hours: number; minutes: number; seconds: number; total: number; arrived: boolean }
export function countdown(now = Date.now()): Countdown {
  const total = Math.max(0, newYearAt(now) - now);
  const s = Math.floor(total / 1000);
  return { days: Math.floor(s / 86400), hours: Math.floor((s % 86400) / 3600), minutes: Math.floor((s % 3600) / 60), seconds: s % 60, total, arrived: total === 0 };
}

/** 1–31 during December (the gift calendar), otherwise 0. */
export function adventDay(now = Date.now()) {
  const { m, d } = tashkent(now);
  return m === 12 ? d : 0;
}

/** Days since the season started (for gently rotating the music and decorations). */
export const seasonDay = (now = Date.now()) => Math.floor((now + TZ_MS) / DAY);

/* ── heroes: the person you walk the map as ── */
export const HEROES = ["worfix", "santa", "snowmaiden", "snowman", "elf", "chopon", "volunteer"] as const;
export type HeroId = (typeof HEROES)[number];
export const isHero = (v: unknown): v is HeroId => typeof v === "string" && (HEROES as readonly string[]).includes(v);
const HERO_KEY = "worfix.hero";
const FESTIVE_HEROES: readonly HeroId[] = ["santa", "snowmaiden", "snowman", "elf"];
export function savedHero(): HeroId {
  try {
    const v = localStorage.getItem(HERO_KEY);
    // out of season the festive heroes (saved during the winter) give way to the official WORFIX one
    if (isHero(v) && (isWinter() || !FESTIVE_HEROES.includes(v))) return v;
  } catch { /* private mode */ }
  return "worfix"; // the festive people are a choice, never the default
}
export function saveHero(h: HeroId) {
  try { localStorage.setItem(HERO_KEY, h); } catch { /* private mode */ }
  window.dispatchEvent(new CustomEvent("worfix:hero", { detail: h }));
}

/* ── the head script: set data-season before paint so nothing flashes ── */
export const SEASON_SCRIPT = `try{var c=JSON.parse(localStorage.getItem("worfix.seasonCfg")||"null")||{mode:"auto",from:"11-20",to:"01-02"},n=new Date(Date.now()+18e6),p=function(x){return(x<10?"0":"")+x},k=p(n.getUTCMonth()+1)+"-"+p(n.getUTCDate()),w=c.mode==="on"||(c.mode==="auto"&&(c.from<=c.to?k>=c.from&&k<=c.to:k>=c.from||k<=c.to));if(w&&localStorage.getItem("worfix.season")!=="off")document.documentElement.dataset.season="winter"}catch(e){}`;
