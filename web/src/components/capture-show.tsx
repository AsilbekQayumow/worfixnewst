"use client";
/**
 * v20: the moment a walk becomes territory plays full screen over the map.
 * New ground draws itself and fills in the player's colour; ground taken from others shows in their colours,
 * cracks and flies apart; a flag drops into the middle; rings of light, the area counts up,
 * and the people it was taken from, revenge, fallen flags and forts appear one after another.
 * Then it gives way to the result card. Tap to skip.
 */
import { useEffect, useMemo, useState } from "react";
import type { Shape } from "@/lib/domain/territory";
import { useFmt, useI18n } from "@/lib/i18n";
import { Icon } from "./icons";

export interface CaptureShowData {
  shape: Shape; color: string; gainedM2: number; areaM2: number;
  takenFrom: { name: string; areaM2: number }[];
  taken: { shape: Shape; color: string }[];
  revenge: boolean; flagsDown: string[]; fortsTaken: string[];
}

const SIZE = 240;
const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Projects lng/lat rings into an SVG box that fits the new area (and the ground taken around it). */
function useProjection(main: Shape, extra: Shape[]) {
  return useMemo(() => {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    const lat0 = main[0]?.[0]?.[0]?.[1] ?? 41;
    const k = Math.cos((lat0 * Math.PI) / 180);
    for (const s of [main, ...extra]) for (const poly of s) for (const ring of poly) for (const [lng, lat] of ring) {
      const x = lng * k, y = -lat;
      if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
    const w = Math.max(maxX - minX, 1e-9), h = Math.max(maxY - minY, 1e-9);
    const scale = (SIZE - 36) / Math.max(w, h);
    const ox = (SIZE - w * scale) / 2, oy = (SIZE - h * scale) / 2;
    const path = (s: Shape) => s.map((poly) => poly.map((ring) => ring.map(([lng, lat], i) => `${i ? "L" : "M"}${(ox + (lng * k - minX) * scale).toFixed(1)} ${(oy + (-lat - minY) * scale).toFixed(1)}`).join(" ") + "Z").join(" ")).join(" ");
    // the centre of the largest ring, for the flag
    let cx = SIZE / 2, cy = SIZE / 2, best = 0;
    for (const poly of main) {
      const ring = poly[0] ?? [];
      if (ring.length > best) {
        best = ring.length;
        cx = ox + (ring.reduce((a, p) => a + p[0] * k, 0) / ring.length - minX) * scale;
        cy = oy + (ring.reduce((a, p) => a - p[1], 0) / ring.length - minY) * scale;
      }
    }
    return { path, cx, cy };
  }, [main, extra]);
}

function useCount(to: number, ms: number, delay: number) {
  const [v, setV] = useState(0);
  useEffect(() => {
    if (reduced()) { setV(to); return; }
    let raf = 0, t0 = 0;
    const id = window.setTimeout(() => {
      const tick = (now: number) => {
        if (!t0) t0 = now;
        const k = Math.min(1, (now - t0) / ms);
        setV(to * (1 - Math.pow(1 - k, 3)));
        if (k < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    }, delay);
    return () => { window.clearTimeout(id); cancelAnimationFrame(raf); };
  }, [to, ms, delay]);
  return v;
}

export function CaptureShow({ data, onDone }: { data: CaptureShowData; onDone: () => void }) {
  const { t } = useI18n();
  const f = useFmt();
  const extra = useMemo(() => data.taken.map((x) => x.shape), [data.taken]);
  const { path, cx, cy } = useProjection(data.shape, extra);
  const took = data.takenFrom.length > 0;
  const grew = data.areaM2 - data.gainedM2 > 1;
  const kind = took ? "take" : grew ? "grow" : "new";
  const area = useCount(data.gainedM2, 1200, 900);
  const len = 4 + data.takenFrom.length + (data.revenge ? 1 : 0) + data.flagsDown.length + data.fortsTaken.length;
  useEffect(() => {
    const id = window.setTimeout(onDone, reduced() ? 1800 : Math.min(6500, 3800 + len * 250));
    void import("@/lib/fx").then(({ buzz }) => { buzz(took ? 80 : 45); if (took) window.setTimeout(() => buzz(40), 700); }).catch(() => undefined);
    return () => window.clearTimeout(id);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  let row = 0;
  const delay = () => ({ ["--d" as string]: `${1.5 + row++ * 0.22}s` });
  return (
    <div className="cshow" data-kind={kind} style={{ ["--me" as string]: data.color }} role="dialog" aria-modal="true" aria-label={t(`cs.k.${kind}`)} onClick={onDone}>
      <div className="cshow-flash" aria-hidden="true" />
      <div className="cshow-rings" aria-hidden="true"><i /><i /><i /></div>
      <div className="cshow-stage">
        <p className="cshow-kicker">{t(`cs.k.${kind}`)}</p>
        <div className="cshow-art" aria-hidden="true">
          <svg viewBox={`0 0 ${SIZE} ${SIZE}`} width={SIZE} height={SIZE}>
            <defs>
              <filter id="cs-glow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="5" /></filter>
            </defs>
            {/* ground that belonged to others: shows, cracks, flies apart */}
            {data.taken.map((x, i) => (
              <g key={i} className="cshow-shard" style={{ ["--i" as string]: i, ["--dx" as string]: `${(i % 2 ? 1 : -1) * (40 + i * 18)}px`, ["--rot" as string]: `${(i % 2 ? 1 : -1) * (25 + i * 9)}deg` }}>
                <path d={path(x.shape)} fill={x.color} fillOpacity={0.75} stroke={x.color} strokeWidth={2} fillRule="evenodd" />
                <path d={path(x.shape)} className="cshow-crack" fill="none" stroke="#fff" strokeWidth={2} strokeDasharray="6 5" fillRule="evenodd" />
              </g>
            ))}
            <path d={path(data.shape)} className="cshow-glow" fill="none" stroke={data.color} strokeWidth={10} filter="url(#cs-glow)" />
            <path d={path(data.shape)} className="cshow-fill" fill={data.color} fillRule="evenodd" />
            <path d={path(data.shape)} className="cshow-line" fill="none" stroke="#fff" strokeWidth={3.5} strokeLinejoin="round" pathLength={1} />
            <g className="cshow-flag" style={{ transformOrigin: `${cx}px ${cy}px` }}>
              <line x1={cx} y1={cy} x2={cx} y2={cy - 46} stroke="#fff" strokeWidth={3} strokeLinecap="round" />
              <path d={`M${cx} ${cy - 46} l26 7 -26 9z`} fill={data.color} stroke="#fff" strokeWidth={2} strokeLinejoin="round" />
              <ellipse cx={cx} cy={cy + 1} rx={9} ry={3.5} fill="rgb(0 0 0 / .35)" />
            </g>
          </svg>
        </div>
        <p className="cshow-area num">+{f.area(area)}</p>
        <ul className="cshow-list">
          {grew && <li style={delay()}><Icon name="map" size={16} />{t("cs.total", { area: f.area(data.areaM2) })}</li>}
          {data.takenFrom.map((x) => <li key={x.name} className="is-take" style={delay()}><span className="cshow-sword">⚔</span>{t("cs.from", { name: x.name, area: f.area(x.areaM2) })}</li>)}
          {data.revenge && <li className="is-revenge" style={delay()}><Icon name="zap" size={16} />{t("tm.r.revenge")}</li>}
          {data.flagsDown.map((n) => <li key={`f-${n}`} className="is-flag" style={delay()}><Icon name="flag" size={16} />{t("cs.flagDown", { name: n })}</li>)}
          {data.fortsTaken.map((n) => <li key={`k-${n}`} className="is-fort" style={delay()}><Icon name="shield" size={16} />{t("cs.fort", { name: n })}</li>)}
        </ul>
        <p className="cshow-tap">{t("cs.tap")}</p>
      </div>
    </div>
  );
}
