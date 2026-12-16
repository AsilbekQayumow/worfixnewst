"use client";
/**
 * v20: the first visit after sign-up explains the platform with a shuffled deck of cards.
 * The top card can be swiped away (or "Keyingi" pressed); it flies off and slides under the deck, the next one rises.
 * Shown once (localStorage "worfix.tour"), before the profile step of onboarding.
 */
import { useRef, useState, type PointerEvent as RPE } from "react";
import { useI18n } from "@/lib/i18n";
import { Icon } from "./icons";
import { FixcoinMark } from "./fixcoin";

const CARDS = [
  { id: "hi", icon: "globe", tone: "lime" },
  { id: "missions", icon: "radar", tone: "teal" },
  { id: "proof", icon: "camera", tone: "sky" },
  { id: "map", icon: "map", tone: "violet" },
  { id: "chests", icon: "gift", tone: "gold" },
  { id: "friends", icon: "message", tone: "berry" },
  { id: "shop", icon: "bag", tone: "lime" },
] as const;

export const TOUR_KEY = "worfix.tour";
export function tourSeen() {
  try { return localStorage.getItem(TOUR_KEY) === "1"; } catch { return true; }
}

export function TourDeck({ onDone }: { onDone: () => void }) {
  const { t } = useI18n();
  const [i, setI] = useState(0);
  const [fly, setFly] = useState<0 | 1 | -1>(0);
  const [dx, setDx] = useState(0);
  const [drag, setDrag] = useState(false);
  const start = useRef<{ x: number; id: number } | null>(null);
  const n = CARDS.length;
  const last = i === n - 1;

  const finish = () => { try { localStorage.setItem(TOUR_KEY, "1"); } catch { /* ignore */ } onDone(); };
  const go = (dir: 1 | -1) => {
    if (fly) return;
    if (dir === 1 && last) { finish(); return; }
    if (dir === -1 && i === 0) return;
    setFly(dir);
    void import("@/lib/fx").then(({ buzz }) => buzz(12)).catch(() => undefined);
    window.setTimeout(() => { setI((x) => x + dir); setFly(0); setDx(0); }, 380);
  };
  const down = (e: RPE<HTMLDivElement>) => { if (fly) return; start.current = { x: e.clientX, id: e.pointerId }; setDrag(true); e.currentTarget.setPointerCapture(e.pointerId); };
  const move = (e: RPE<HTMLDivElement>) => { if (start.current?.id === e.pointerId) setDx(e.clientX - start.current.x); };
  const up = (e: RPE<HTMLDivElement>) => {
    if (start.current?.id !== e.pointerId) return;
    start.current = null; setDrag(false);
    if (dx < -70) go(1); else if (dx > 70) go(i === 0 ? 1 : -1); else setDx(0);
  };

  // the cards still to come, top first; the ones already seen sit at the bottom of the pile
  const order = [...CARDS.slice(i), ...CARDS.slice(0, i)];
  return (
    <div className="tour" role="region" aria-roledescription={t("tour.deck")} aria-label={t("tour.title")}>
      <div className="tour-sky" aria-hidden="true"><i /><i /><i /></div>
      <div className="tour-top">
        <span className="tour-count num">{i + 1} / {n}</span>
        <button type="button" className="tour-skip" onClick={finish}>{t("tour.skip")}</button>
      </div>
      <div className="tour-deck">
        {order.slice(0, 4).reverse().map((c, k, arr) => {
          const depth = arr.length - 1 - k; // 0 = top card
          const top = depth === 0;
          const style = top
            ? { transform: fly ? `translateX(${fly === 1 ? -130 : 130}%) rotate(${fly === 1 ? -22 : 22}deg)` : `translateX(${dx}px) rotate(${dx / 18}deg)`, transition: drag && !fly ? "none" : undefined }
            : { ["--d" as string]: depth };
          return (
            <div key={c.id} className="tour-card" data-tone={c.tone} data-top={top || undefined} data-fly={top && fly ? fly : undefined}
              style={style} aria-hidden={!top || undefined}
              onPointerDown={top ? down : undefined} onPointerMove={top ? move : undefined} onPointerUp={top ? up : undefined} onPointerCancel={top ? up : undefined}>
              <div className="tour-art">
                <span className="tour-art-glow" />
                {c.id === "chests" ? <FixcoinMark size={92} className="tour-coin" /> : <span className="tour-icon"><Icon name={c.icon} size={58} /></span>}
              </div>
              <div className="tour-body">
                <h2>{t(`tour.${c.id}.h`)}</h2>
                <p>{t(`tour.${c.id}.b`)}</p>
              </div>
            </div>
          );
        })}
      </div>
      <div className="tour-dots" aria-hidden="true">{CARDS.map((c, k) => <i key={c.id} data-on={k === i || undefined} />)}</div>
      <div className="tour-actions">
        <button type="button" className="btn btn-ghost btn-lg" onClick={() => go(-1)} disabled={i === 0}><Icon name="arrowLeft" size={18} />{t("tour.back")}</button>
        <button type="button" className="btn btn-primary btn-lg tour-next" onClick={() => go(1)}>{last ? t("tour.start") : t("tour.next")}{!last && <Icon name="arrowRight" size={18} />}</button>
      </div>
      <p className="tour-hint">{t("tour.swipe")}</p>
    </div>
  );
}
