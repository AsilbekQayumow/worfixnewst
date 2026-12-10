"use client";
/**
 * v13: a reward fills the screen. A gift (daily chest, map chest, New Year calendar, mission flash) bounces, the lid
 * flies off, XP and Fixcoin count up, coins rain, confetti. One host, mounted once in the app shell; any code
 * can call `showReward()`.
 */
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/lib/i18n";
import { ChestArt } from "./game";
import { Icon } from "./icons";

export interface RewardShow { kind: string; xp: number; coins: number; boost?: boolean; title?: string }
type Listener = (r: RewardShow) => void;
let listener: Listener | null = null;
const waiting: RewardShow[] = [];
/** Shows the reward screen. Returns false when no host is mounted (the caller falls back to a toast). */
export function showReward(r: RewardShow) {
  if (!listener) return false;
  listener(r);
  return true;
}
void waiting;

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

export function RewardHost() {
  const { t } = useI18n();
  const [r, setR] = useState<RewardShow | null>(null);
  const [opened, setOpened] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    listener = (x) => { setOpened(false); setR(x); };
    return () => { listener = null; };
  }, []);
  useEffect(() => {
    if (!r) return;
    const wait = reduced() ? 0 : 650;
    const id = window.setTimeout(() => {
      setOpened(true);
      void import("@/lib/fx").then(({ celebrate, buzz }) => { celebrate(null, r.kind === "legendary" || r.kind === "week" ? 170 : 110); buzz(40); });
      closeRef.current?.focus();
    }, wait);
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setR(null); };
    window.addEventListener("keydown", key);
    return () => { window.clearTimeout(id); window.removeEventListener("keydown", key); };
  }, [r]);
  const xp = useCount(opened && r ? r.xp : 0, 800, 150);
  const coins = useCount(opened && r ? r.coins : 0, 900, 350);
  if (!r) return null;
  const tone = r.kind === "legendary" || r.kind === "week" ? "gold" : r.kind === "rare" ? "violet" : r.kind === "flash" || r.kind === "boost" ? "sky" : "green";
  const chest = r.kind === "week" ? "legendary" : r.kind === "day" ? "common" : r.kind;
  return (
    <div className="rw" data-tone={tone} data-open={opened || undefined} role="dialog" aria-modal="true" aria-label={t("rw.title")} onClick={(e) => { if (e.target === e.currentTarget && opened) setR(null); }}>
      <div className="rw-rays" aria-hidden="true" />
      <div className="rw-glow" aria-hidden="true" />
      <div className="rw-stage">
        <p className="rw-kicker">{r.title ?? t(`rw.k.${r.kind}`)}</p>
        <div className="rw-gift"><ChestArt kind={chest} size={168} open={opened} /></div>
        <div className="rw-nums" aria-live="polite">
          {r.coins > 0 && (
            <div className="rw-num"><span className="rw-ico coin" aria-hidden="true">F</span><b className="num">+{coins}</b><span>Fixcoin</span></div>
          )}
          {r.xp > 0 && (
            <div className="rw-num"><span className="rw-ico xp"><Icon name="zap" size={30} /></span><b className="num">+{xp}</b><span>XP</span></div>
          )}
          {r.boost && <div className="rw-num"><span className="rw-ico xp"><Icon name="zap" size={30} /></span><b>{t("rw.boost")}</b></div>}
        </div>
        <button ref={closeRef} type="button" className="btn btn-primary btn-lg rw-btn" onClick={() => setR(null)}>{t("rw.ok")}</button>
      </div>
      <div className="rw-coins" aria-hidden="true">
        {opened && r.coins > 0 && Array.from({ length: 16 }, (_, i) => <i key={i} style={{ ["--i" as string]: i }} />)}
      </div>
    </div>
  );
}
