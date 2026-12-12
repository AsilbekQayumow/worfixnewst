"use client";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { angleTo, handlePoint, HANDLES, hit, resize, snapMove, type Guides, type Handle } from "@/lib/cards/geometry";
import { boxOf, drawDoc, loadImages, type Images } from "@/lib/cards/render";
import { FONTS, type CardDoc, type Layer } from "@/lib/cards/types";

interface Props {
  doc: CardDoc;
  selId: string | null;
  zoom: number;
  onSelect(id: string | null): void;
  onPatch(id: string, patch: Partial<Layer>, key: string): void;
  onEditText(id: string): void;
}
type Drag =
  | { kind: "move"; id: string; sx: number; sy: number; box: { x: number; y: number; w: number; h: number }; key: string; moved: boolean }
  | { kind: "resize"; id: string; handle: Exclude<Handle, "rot">; sx: number; sy: number; layer: Layer; key: string }
  | { kind: "rot"; id: string; key: string };

export function Stage({ doc, selId, zoom, onSelect, onPatch, onEditText }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const [avail, setAvail] = useState({ w: 360, h: 360 });
  const [imgs, setImgs] = useState<Images>({});
  const [fontTick, setFontTick] = useState(0);
  const [guides, setGuides] = useState<Guides>({ x: [], y: [] });
  const drag = useRef<Drag | null>(null);
  const lastTap = useRef({ id: "", at: 0 });

  useLayoutEffect(() => {
    const el = wrap.current; if (!el) return;
    const ro = new ResizeObserver(() => setAvail({ w: el.clientWidth - 24, h: el.clientHeight - 24 }));
    ro.observe(el); setAvail({ w: el.clientWidth - 24, h: el.clientHeight - 24 });
    return () => ro.disconnect();
  }, []);
  useEffect(() => { // webfonts load late: draw again when they are ready
    const fonts = (document as Document & { fonts?: FontFaceSet }).fonts; if (!fonts) return;
    Promise.all(Object.values(FONTS).map((f) => fonts.load(`700 40px ${f.css}`).catch(() => null))).then(() => setFontTick((n) => n + 1));
  }, []);
  const srcKey = useMemo(() => JSON.stringify([doc.bg.image?.length, doc.layers.map((l) => (l.type === "image" ? l.src.length : l.type === "logo" ? 1 : 0))]), [doc]);
  useEffect(() => { let on = true; loadImages(doc).then((m) => on && setImgs(m)); return () => { on = false; }; }, [srcKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const fit = Math.max(0.05, Math.min(avail.w / doc.w, avail.h / doc.h));
  const scale = fit * zoom;
  const cssW = doc.w * scale, cssH = doc.h * scale;

  useEffect(() => {
    const c = cv.current; if (!c) return;
    const k = Math.min(2, window.devicePixelRatio || 1) * scale;
    const pw = Math.max(1, Math.min(2400, Math.round(doc.w * k))), ph = Math.max(1, Math.round((pw / doc.w) * doc.h));
    if (c.width !== pw || c.height !== ph) { c.width = pw; c.height = ph; }
    const ctx = c.getContext("2d")!;
    ctx.setTransform(pw / doc.w, 0, 0, ph / doc.h, 0, 0);
    drawDoc(ctx, doc, imgs);
  }, [doc, imgs, scale, fontTick]);

  const toDoc = useCallback((e: { clientX: number; clientY: number }) => {
    const r = cv.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * doc.w, y: ((e.clientY - r.top) / r.height) * doc.h };
  }, [doc.w, doc.h]);

  const sel = doc.layers.find((l) => l.id === selId) ?? null;
  const selBox = sel ? boxOf(sel) : null;
  const R = 16 / scale; // handle radius in document units

  function down(e: React.PointerEvent) {
    const p = toDoc(e);
    if (sel && selBox && !sel.locked) {
      for (const h of [...HANDLES, "rot" as Handle]) {
        const hp = handlePoint(selBox, sel.rot, h, 44 / scale);
        if (Math.hypot(hp.x - p.x, hp.y - p.y) <= R * 1.5) {
          (e.target as Element).setPointerCapture?.(e.pointerId);
          const key = `g${Date.now()}`;
          drag.current = h === "rot" ? { kind: "rot", id: sel.id, key } : { kind: "resize", id: sel.id, handle: h, sx: p.x, sy: p.y, layer: sel, key };
          return;
        }
      }
    }
    let target: Layer | null = null;
    for (let i = doc.layers.length - 1; i >= 0; i--) {
      const l = doc.layers[i];
      if (l.hidden || l.locked) continue;
      const b = boxOf(l);
      if (hit(b, l.rot, p.x, p.y, Math.max(0, (20 / scale - Math.min(b.w, b.h)) / 2))) { target = l; break; }
    }
    if (!target) { onSelect(null); return; }
    onSelect(target.id);
    const now = Date.now();
    if (target.type === "text" && lastTap.current.id === target.id && now - lastTap.current.at < 350) onEditText(target.id);
    lastTap.current = { id: target.id, at: now };
    (e.target as Element).setPointerCapture?.(e.pointerId);
    drag.current = { kind: "move", id: target.id, sx: p.x, sy: p.y, box: boxOf(target), key: `g${now}`, moved: false };
  }

  function move(e: React.PointerEvent) {
    const d = drag.current; if (!d) return;
    const p = toDoc(e);
    if (d.kind === "move") {
      const dx = p.x - d.sx, dy = p.y - d.sy;
      if (!d.moved && Math.hypot(dx, dy) * scale < 3) return;
      d.moved = true;
      const others = doc.layers.filter((l) => l.id !== d.id && !l.hidden).map(boxOf);
      const s = snapMove(d.box, dx, dy, others, doc.w, doc.h, 8 / scale);
      setGuides(s.guides);
      onPatch(d.id, { x: Math.round(s.x), y: Math.round(s.y) }, d.key);
    } else if (d.kind === "resize") {
      const l = d.layer, b0 = boxOf(l);
      const keep = l.type === "icon" || l.type === "logo";
      const r = resize(b0, l.rot, d.handle, p.x - d.sx, p.y - d.sy, keep && d.handle.length === 2, l.type === "text" ? 40 : 16, l.type === "text");
      const patch: Partial<Layer> = { x: Math.round(r.box.x), y: Math.round(r.box.y), w: Math.round(r.box.w), h: Math.round(r.box.h) };
      if (l.type === "text" && d.handle.length === 2) (patch as { size: number }).size = Math.max(8, Math.round(l.size * r.scale));
      onPatch(d.id, patch, d.key);
    } else {
      const l = doc.layers.find((x) => x.id === d.id); if (!l) return;
      onPatch(d.id, { rot: angleTo(boxOf(l), p.x, p.y, !e.shiftKey) }, d.key);
    }
  }
  const up = () => { drag.current = null; setGuides({ x: [], y: [] }); };

  const hs = 14 / scale;
  return (
    <div ref={wrap} className="ce-stage-wrap" onPointerDown={(e) => { if (e.target === e.currentTarget) onSelect(null); }}>
      <div className="ce-stage" style={{ width: cssW, height: cssH }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <canvas ref={cv} style={{ width: "100%", height: "100%", display: "block" }} aria-label="Karta" />
        <svg viewBox={`0 0 ${doc.w} ${doc.h}`} className="ce-overlay" aria-hidden>
          {guides.x.map((x, i) => <line key={`x${i}`} x1={x} x2={x} y1={0} y2={doc.h} stroke="#f0abfc" strokeWidth={1.5 / scale} />)}
          {guides.y.map((y, i) => <line key={`y${i}`} y1={y} y2={y} x1={0} x2={doc.w} stroke="#f0abfc" strokeWidth={1.5 / scale} />)}
          {sel && selBox && !sel.hidden && (
            <g transform={`rotate(${sel.rot} ${selBox.x + selBox.w / 2} ${selBox.y + selBox.h / 2})`}>
              <rect x={selBox.x} y={selBox.y} width={selBox.w} height={selBox.h} fill="none" stroke="#38bdf8" strokeWidth={2 / scale} strokeDasharray={sel.locked ? `${6 / scale} ${4 / scale}` : undefined} />
              {!sel.locked && <>
                <line x1={selBox.x + selBox.w / 2} y1={selBox.y} x2={selBox.x + selBox.w / 2} y2={selBox.y - 44 / scale} stroke="#38bdf8" strokeWidth={2 / scale} />
                <circle cx={selBox.x + selBox.w / 2} cy={selBox.y - 44 / scale} r={hs * 0.7} fill="#fff" stroke="#38bdf8" strokeWidth={2 / scale} />
                {HANDLES.filter((h) => !(sel.type === "text" && (h === "n" || h === "s"))).map((h) => {
                  const q = { nw: [0, 0], n: [0.5, 0], ne: [1, 0], e: [1, 0.5], se: [1, 1], s: [0.5, 1], sw: [0, 1], w: [0, 0.5] }[h]!;
                  return <rect key={h} x={selBox.x + selBox.w * q[0] - hs / 2} y={selBox.y + selBox.h * q[1] - hs / 2} width={hs} height={hs} rx={hs * 0.25} fill="#fff" stroke="#38bdf8" strokeWidth={2 / scale} />;
                })}
              </>}
            </g>
          )}
        </svg>
      </div>
    </div>
  );
}
