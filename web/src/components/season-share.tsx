"use client";
import { useEffect, useRef, useState } from "react";
import { Button, useToast } from "@/components/ui";
import { useFmt, useI18n } from "@/lib/i18n";
import { centerOf, type Shape } from "@/lib/domain/territory";
import { drawFlag, FLAG_H, FLAG_W, readFlag } from "@/lib/game/pixel-flag";
import { personColor } from "@/lib/map-colors";

interface Area { id: string; userId: string; name: string; shape: Shape; relation: "mine" | "group" | "other"; mapColor: string | null; pixel?: string | null; groupFlag?: string | null; areaM2: number }

/**
 * v10: the season as one picture (1080 × 1350, Instagram's portrait size): every area this month in its owner's colour
 * with the flags flying over it, and my numbers underneath. Download it or share it straight from the phone.
 */
export function SeasonShare({ areas, name, myAreaM2, rank, of, color }: { areas: Area[]; name: string; myAreaM2: number; rank: number | null; of: number; color: string }) {
  const { t } = useI18n();
  const f = useFmt();
  const toast = useToast();
  const ref = useRef<HTMLCanvasElement>(null);
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const W = 1080, H = 1350;
    cv.width = W; cv.height = H;
    const x = cv.getContext("2d")!;
    const bg = x.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#06261a"); bg.addColorStop(1, "#0d4d2c");
    x.fillStyle = bg; x.fillRect(0, 0, W, H);
    // faint grid
    x.strokeStyle = "rgba(124,231,164,.07)"; x.lineWidth = 2;
    for (let i = 0; i <= W; i += 60) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, H); x.stroke(); }
    for (let j = 0; j <= H; j += 60) { x.beginPath(); x.moveTo(0, j); x.lineTo(W, j); x.stroke(); }
    // title
    x.fillStyle = "#7ce7a4"; x.font = '800 34px "Host Grotesk Variable", "Onest Variable", sans-serif'; x.textBaseline = "top";
    x.fillText("WORFIX", 72, 70);
    x.fillStyle = "#ffffff"; x.font = '900 72px "Host Grotesk Variable", "Onest Variable", sans-serif';
    x.fillText(t("tm.seasonCard", { month: f.month() }), 72, 116);
    // the map: fit every area into the frame (equirectangular, scaled by latitude)
    const box = { x: 72, y: 230, w: W - 144, h: 760 };
    x.fillStyle = "rgba(255,255,255,.05)"; roundRect(x, box.x, box.y, box.w, box.h, 36); x.fill();
    const pts = areas.flatMap((a) => a.shape.flatMap((p) => p[0] ?? []));
    if (pts.length) {
      let w = 180, e = -180, so = 90, n = -90;
      for (const [lng, lat] of pts) { w = Math.min(w, lng); e = Math.max(e, lng); so = Math.min(so, lat); n = Math.max(n, lat); }
      const k = Math.cos((((so + n) / 2) * Math.PI) / 180);
      const sw = (e - w) * k || 0.001, sh = n - so || 0.001;
      const sc = Math.min((box.w - 80) / sw, (box.h - 80) / sh);
      const ox = box.x + (box.w - sw * sc) / 2, oy = box.y + (box.h - sh * sc) / 2;
      const P = (lng: number, lat: number): [number, number] => [ox + (lng - w) * k * sc, oy + (n - lat) * sc];
      const sorted = [...areas].sort((a, b) => (a.relation === "mine" ? 1 : 0) - (b.relation === "mine" ? 1 : 0));
      for (const a of sorted) {
        const c = a.relation === "mine" ? color : personColor(a.userId, a.mapColor);
        for (const poly of a.shape) {
          x.beginPath();
          for (const ring of poly) ring.forEach(([lng, lat], i) => { const [px, py] = P(lng, lat); if (i) x.lineTo(px, py); else x.moveTo(px, py); });
          x.closePath();
          x.globalAlpha = a.relation === "mine" ? 0.75 : 0.45; x.fillStyle = c; x.fill("evenodd");
          x.globalAlpha = 1; x.lineWidth = a.relation === "mine" ? 5 : 2.5; x.strokeStyle = a.relation === "mine" ? "#ffffff" : c; x.stroke();
        }
      }
      // flags over the areas
      for (const a of sorted) {
        const flag = readFlag(a.pixel);
        if (!flag || !a.shape.length) continue;
        const c = centerOf(a.shape);
        const [px, py] = P(c.lng, c.lat);
        const cell = a.relation === "mine" ? 3 : 2;
        x.fillStyle = "#d6d3cc"; x.fillRect(px - 2, py - FLAG_H * cell - 34, 4, FLAG_H * cell + 34);
        x.fillStyle = "#ffffff"; x.fillRect(px, py - FLAG_H * cell - 36, FLAG_W * cell + 4, FLAG_H * cell + 4);
        drawFlag(x, flag, px + 2, py - FLAG_H * cell - 34, cell);
      }
    }
    // my numbers
    x.fillStyle = "#ffffff"; x.font = '900 96px "Host Grotesk Variable", "Onest Variable", sans-serif';
    x.fillText(f.area(myAreaM2), 72, 1030);
    x.fillStyle = "#b8f3cc"; x.font = '700 36px "Host Grotesk Variable", "Onest Variable", sans-serif';
    x.fillText([name, rank ? `#${rank} / ${of}` : ""].filter(Boolean).join(" · "), 72, 1146);
    x.fillStyle = "#7ce7a4"; x.font = '800 34px "Host Grotesk Variable", "Onest Variable", sans-serif';
    x.fillText("worfix.uz", 72, 1236);
    setUrl(cv.toDataURL("image/png"));
  }, [areas, name, myAreaM2, rank, of, color, t, f]);

  const share = async () => {
    if (!ref.current) return;
    const blob = await new Promise<Blob | null>((r) => ref.current!.toBlob(r, "image/png"));
    if (!blob) return;
    const file = new File([blob], "worfix-season.png", { type: "image/png" });
    const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
    if (nav.share && nav.canShare?.({ files: [file] })) { try { await nav.share({ files: [file], text: "worfix.uz" }); } catch { /* cancelled */ } }
    else toast(t("tm.shareSeason"));
  };

  return (
    <div className="stack g12 season-share">
      <canvas ref={ref} className="season-share-canvas" aria-label={t("tm.shareSeason")} />
      <div className="row g8">
        {url && <a className="btn btn-secondary grow" href={url} download="worfix-season.png">PNG</a>}
        <Button variant="primary" icon="share" className="grow" onClick={() => void share()}>{t("tm.shareSeason")}</Button>
      </div>
    </div>
  );
}

function roundRect(x: CanvasRenderingContext2D, X: number, Y: number, w: number, h: number, r: number) {
  x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + w, Y, X + w, Y + h, r); x.arcTo(X + w, Y + h, X, Y + h, r); x.arcTo(X, Y + h, X, Y, r); x.arcTo(X, Y, X + w, Y, r); x.closePath();
}
