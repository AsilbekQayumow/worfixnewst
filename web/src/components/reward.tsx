"use client";
/**
 * v17: a reward fills the whole screen. A chest (daily, map, quest, season, battle, duel) drops in on an aurora sky,
 * shakes, bursts open with a flash and a ring of light, the Fixcoin and XP count up, coins rain and confetti flies.
 * A New Year gift unwraps the same way and shows its look or its double-XP boost (a gift never holds Fixcoin or XP).
 * One host, mounted once in the app shell; any code can call `showReward()`.
 */
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/lib/i18n";
import { cosmetic } from "@/lib/game/season";
import { ChestArt, GiftArt } from "./game";
import { FixcoinMark } from "./fixcoin";
import { Icon } from "./icons";

export interface RewardShow {
  kind: string; xp: number; coins: number; boost?: boolean; title?: string;
  /** a look that came with it (cosmetic id) */
  item?: string | null;
  /** a New Year gift's double-XP boost: until when */
  boostMin?: number; boostUntil?: string | null;
  /** a daily chest: say when the next one comes */
  next?: boolean;
}
type Listener = (r: RewardShow) => void;
let listener: Listener | null = null;
/** Shows the reward screen. Returns false when no host is mounted (the caller falls back to a toast). */
export function showReward(r: RewardShow) {
  if (!listener) return false;
  listener(r);
  return true;
}

const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function useCount(to: number, ms = 900, delay = 700) {
  const [v, setV] = useState(0);
  useEffect(() => {
    if (!to) { setV(0); return; }
    if (reduced()) { setV(to); return; }
    let raf = 0, t0 = 0;
    const timer = window.setTimeout(() => {
      const tick = (now: number) => {
        if (!t0) t0 = now;
        const k = Math.min(1, (now - t0) / ms);
        setV(Math.round(to * (1 - Math.pow(1 - k, 3))));
        if (k < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    }, delay);
    return () => { window.clearTimeout(timer); cancelAnimationFrame(raf); };
  }, [to, ms, delay]);
  return v;
}

const CHEST_OF: Record<string, string> = { day: "common", week: "legendary", right: "quiz", quest: "common", tier: "rare", battle: "legendary", duel: "rare", boost: "boost" };
const TONE_OF: Record<string, string> = { legendary: "gold", week: "gold", battle: "gold", rare: "violet", tier: "violet", duel: "violet", flash: "sky", boost: "sky", right: "sky", quiz: "sky", advent: "berry" };

export function RewardHost() {
  const { t } = useI18n();
  const [r, setR] = useState<RewardShow | null>(null);
  const [phase, setPhase] = useState<"drop" | "open">("drop");
  const closeRef = useRef<HTMLButtonElement>(null);
  const opened = phase === "open";
  useEffect(() => {
    listener = (x) => { setPhase("drop"); setR(x); };
    return () => { listener = null; };
  }, []);
  const burst = () => {
    if (!r || opened) return;
    setPhase("open");
    const big = ["legendary", "week", "battle", "advent"].includes(r.kind);
    void import("@/lib/fx").then(({ celebrate, buzz }) => { celebrate(null, big ? 180 : 120); buzz(big ? 70 : 45); });
    window.setTimeout(() => closeRef.current?.focus(), 400);
  };
  // the chest drops and shakes, then opens by itself (or at the first tap)
  useEffect(() => {
    if (!r) return;
    const id = window.setTimeout(burst, reduced() ? 0 : 1300);
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setR(null); };
    window.addEventListener("keydown", key);
    document.documentElement.dataset.rw = "1";
    return () => { window.clearTimeout(id); window.removeEventListener("keydown", key); delete document.documentElement.dataset.rw; };
  }, [r]); // eslint-disable-line react-hooks/exhaustive-deps
  const xp = useCount(opened && r ? r.xp : 0, 900, 350);
  const coins = useCount(opened && r ? r.coins : 0, 1000, 550);
  if (!r) return null;
  const gift = r.kind === "advent";
  const tone = TONE_OF[r.kind] ?? "green";
  const chest = CHEST_OF[r.kind] ?? r.kind;
  const day = Number(new Date(Date.now() + 5 * 3_600_000).toISOString().slice(8, 10));
  const kicker = r.title ?? (gift ? t("rw.k.advent", { n: day }) : t(`rw.k.${r.kind}`));
  const look = r.item ? cosmetic(r.item) : null;
  const boostLeft = r.boostUntil ? Math.max(1, Math.round((Date.parse(r.boostUntil) - Date.now()) / 60_000)) : 0;
  return (
    <div className="rw" data-tone={tone} data-phase={phase} data-gift={gift || undefined} role="dialog" aria-modal="true" aria-label={kicker}
      onClick={(e) => { if (!opened) burst(); else if (e.target === e.currentTarget) setR(null); }}>
      <div className="rw-sky" aria-hidden="true"><i /><i /><i /></div>
      <div className="rw-rays" aria-hidden="true" />
      <div className="rw-glow" aria-hidden="true" />
      <div className="rw-flash" aria-hidden="true" />
      <div className="rw-ring" aria-hidden="true" />
      <div className="rw-sparks" aria-hidden="true">{Array.from({ length: 14 }, (_, i) => <i key={i} style={{ ["--i" as string]: i }} />)}</div>
      <div className="rw-stage">
        <p className="rw-kicker">{kicker}</p>
        <div className="rw-gift">
          {gift ? <GiftArt kind={day === 31 ? "legendary" : day % 7 === 0 ? "rare" : "common"} size={200} open={opened} /> : <ChestArt kind={chest} size={200} open={opened} />}
        </div>
        {!opened && <p className="rw-tap">{t("rw.tap")}</p>}
        <div className="rw-nums" aria-live="polite">
          {r.coins > 0 && (
            <div className="rw-num"><FixcoinMark size={56} className="rw-coin" /><b className="num">+{coins}</b><span>Fixcoin</span></div>
          )}
          {r.xp > 0 && (
            <div className="rw-num"><span className="rw-ico xp"><Icon name="zap" size={30} /></span><b className="num">+{xp}</b><span>XP</span></div>
          )}
          {look && (
            <div className="rw-num rw-look" data-rarity={look.rarity}><span className="rw-ico look"><Icon name={look.slot === "flag" ? "flag" : look.slot === "frame" ? "user" : look.slot === "title" ? "award" : "map"} size={28} /></span>
              <span className="stack"><small>{t("rw.item")}</small><b>{t(`cos.${look.id}`)}</b></span></div>
          )}
          {(r.boost || boostLeft > 0) && <div className="rw-num"><span className="rw-ico xp"><Icon name="zap" size={30} /></span><b className="rw-boost">{boostLeft ? t("rw.boostMin", { n: boostLeft }) : t("rw.boost")}</b></div>}
        </div>
        {r.next && opened && <p className="rw-next">{t("rw.next")}</p>}
        <button ref={closeRef} type="button" className="btn btn-primary btn-lg rw-btn" onClick={(e) => { e.stopPropagation(); setR(null); }}>{t("rw.ok")}</button>
      </div>
      <div className="rw-coins" aria-hidden="true">
        {opened && r.coins > 0 && Array.from({ length: 22 }, (_, i) => <i key={i} style={{ ["--i" as string]: i }} />)}
      </div>
    </div>
  );
}
