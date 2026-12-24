"use client";
/**
 * A reward fills the whole screen. One flat colour floods out from the centre, a 3D chest falls in, strains and bursts: Fixcoins and flag
 * pixels fly, the coins gather into the counter (lib/reward-fx.ts draws it). Without motion the chest simply stands open.
 * One host, mounted once in the app shell; any code can call `showReward()`.
 */
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/lib/i18n";
import { cosmetic } from "@/lib/game/season";
import { isLite } from "@/lib/perf";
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

const TONE_OF: Record<string, string> = { legendary: "gold", week: "gold", battle: "gold", rare: "violet", tier: "violet", duel: "violet", flash: "sky", boost: "sky", right: "sky", quiz: "sky", advent: "berry" };

export function RewardHost() {
  const { t } = useI18n();
  const [r, setR] = useState<RewardShow | null>(null);
  const [phase, setPhase] = useState<"drop" | "open">("drop");
  const [still, setStill] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null), stand = useRef<HTMLDivElement>(null), purse = useRef<HTMLSpanElement>(null);
  const show = useRef<{ open: () => void; stop: () => void } | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const opened = phase === "open";
  useEffect(() => {
    listener = (x) => { setPhase("drop"); setR(x); };
    return () => { listener = null; };
  }, []);
  const openedAt = useRef(0);
  const burst = () => {
    if (!r || opened) return;
    setPhase("open"); openedAt.current = Date.now();
    const big = ["legendary", "week", "battle", "advent"].includes(r.kind);
    show.current?.open();
    void import("@/lib/fx").then(({ buzz }) => buzz(big ? 70 : 45));
    window.setTimeout(() => closeRef.current?.focus(), 400);
  };
  const burstRef = useRef(burst);
  burstRef.current = burst;
  // the pictures are fetched once the app is idle
  useEffect(() => {
    if (reduced() || isLite()) return;
    const id = window.setTimeout(() => void import("@/lib/reward-fx").then((m) => m.preloadReward()).catch(() => undefined), 5000);
    return () => window.clearTimeout(id);
  }, []);
  // the chest drops and shakes, then opens by itself (or at the first tap)
  useEffect(() => {
    if (!r) return;
    let off = false, id = 0;
    setStill(false);
    if (reduced()) { setStill(true); setPhase("open"); }
    else void import("@/lib/reward-fx").then(({ playReward }) => playReward(canvas.current!, {
      stand: () => stand.current?.getBoundingClientRect(), counter: () => purse.current?.getBoundingClientRect(),
      coins: r.coins, big: ["legendary", "week", "battle", "advent"].includes(r.kind),
      onLand: () => stand.current?.closest(".rw-stage")?.animate([{ translate: "0 0" }, { translate: "0 9px" }, { translate: "0 -5px" }, { translate: "0 2px" }, { translate: "0 0" }], 300),
      onCoin: () => purse.current?.animate([{ scale: 1 }, { scale: 1.28 }, { scale: 1 }], 160),
    })).then((s) => { if (off) { s.stop(); return; } show.current = s; id = window.setTimeout(() => burstRef.current(), 2150); }).catch(() => { if (!off) { setStill(true); setPhase("open"); } });
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setR(null); };
    window.addEventListener("keydown", key);
    document.documentElement.dataset.rw = "1";
    return () => { off = true; show.current?.stop(); show.current = null; window.clearTimeout(id); window.removeEventListener("keydown", key); delete document.documentElement.dataset.rw; };
  }, [r]); // eslint-disable-line react-hooks/exhaustive-deps
  const xp = useCount(opened && r ? r.xp : 0, 900, 500);
  const coins = useCount(opened && r ? r.coins : 0, 900, 1350);
  if (!r) return null;
  const gift = r.kind === "advent";
  const tone = TONE_OF[r.kind] ?? "green";
  const day = Number(new Date(Date.now() + 5 * 3_600_000).toISOString().slice(8, 10));
  const kicker = r.title ?? (gift ? t("rw.k.advent", { n: day }) : t(`rw.k.${r.kind}`));
  const look = r.item ? cosmetic(r.item) : null;
  const boostLeft = r.boostUntil ? Math.max(1, Math.round((Date.parse(r.boostUntil) - Date.now()) / 60_000)) : 0;
  return (
    <div className="rw" data-tone={tone} data-phase={phase} data-gift={gift || undefined} role="dialog" aria-modal="true" aria-label={kicker}
      onClick={(e) => { if (!opened) burst(); else if (e.target === e.currentTarget && Date.now() - openedAt.current > 2200) setR(null); }}>
      <div className="rw-rays" aria-hidden="true" />
      <div className="rw-flash" aria-hidden="true" />
      <canvas ref={canvas} className="rw-canvas" aria-hidden="true" />
      <div className="rw-stage">
        <p className="rw-kicker">{kicker}</p>
        <div className="rw-gift" ref={stand}>{still && <img src="/brand/o/chest-full.webp" alt="" width={446} height={496} />}</div>
        {!opened && <p className="rw-tap">{t("rw.tap")}</p>}
        <div className="rw-nums" aria-live="polite">
          {r.coins > 0 && (
            <div className="rw-num"><span ref={purse} className="rw-purse"><FixcoinMark size={56} /></span><b className="num">+{coins}</b><span>Fixcoin</span></div>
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
    </div>
  );
}
