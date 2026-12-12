/** Draws a CardDoc on a 2D canvas. Pure drawing: the images it needs are passed in already loaded. */
import icons from "./icons.json";
import { FONTS, LOGO_SRC, type CardDoc, type Grad, type IconLayer, type ImageLayer, type Layer, type ShapeLayer, type TextLayer } from "./types";

export type Images = Record<string, CanvasImageSource | undefined>;
export const ICON_PATHS = (icons as { paths: Record<string, string> }).paths;
export const ICON_GROUPS = (icons as { groups: { name: string; icons: string[] }[] }).groups;
const pathCache = new Map<string, Path2D>();
const iconPath = (name: string) => { let p = pathCache.get(name); if (!p && ICON_PATHS[name]) { p = new Path2D(ICON_PATHS[name]); pathCache.set(name, p); } return p; };

export interface Box { x: number; y: number; w: number; h: number }

/* ───────────── text layout ───────────── */
let measureCtx: CanvasRenderingContext2D | null = null;
const mctx = () => (measureCtx ??= document.createElement("canvas").getContext("2d")!);
const fontOf = (l: TextLayer) => `${l.italic ? "italic " : ""}${l.weight} ${l.size}px ${FONTS[l.font].css}`;

function widthOf(ctx: CanvasRenderingContext2D, s: string, spacing: number) {
  return ctx.measureText(s).width + (spacing ? spacing * s.length : 0);
}
export function layoutText(ctx: CanvasRenderingContext2D, l: TextLayer) {
  ctx.font = fontOf(l);
  const src = l.upper ? l.text.toUpperCase() : l.text;
  const lines: string[] = [];
  for (const para of src.split("\n")) {
    let line = "";
    for (const word of para.split(" ")) {
      const t = line ? `${line} ${word}` : word;
      if (line && widthOf(ctx, t, l.spacing) > l.w) { lines.push(line); line = word; } else line = t;
    }
    lines.push(line);
  }
  const lh = l.size * l.lineHeight;
  return { lines, lh, height: Math.max(lh, lines.length * lh) };
}
/** The layer's box; a text layer's height follows its text. */
export function boxOf(l: Layer): Box {
  if (l.type !== "text" || typeof document === "undefined") return { x: l.x, y: l.y, w: l.w, h: l.h };
  return { x: l.x, y: l.y, w: l.w, h: layoutText(mctx(), l).height };
}

/* ───────────── drawing ───────────── */
function gradient(ctx: CanvasRenderingContext2D, g: Grad, w: number, h: number, radial = false) {
  if (radial) { const r = Math.hypot(w, h) / 2; const gr = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, r); gr.addColorStop(0, g.from); gr.addColorStop(1, g.to); return gr; }
  const a = ((g.angle - 90) * Math.PI) / 180; // CSS: 0deg points up, 90deg right
  const len = Math.abs(w * Math.sin((g.angle * Math.PI) / 180)) + Math.abs(h * Math.cos((g.angle * Math.PI) / 180));
  const cx = w / 2, cy = h / 2, dx = (Math.cos(a) * len) / 2, dy = (Math.sin(a) * len) / 2;
  const gr = ctx.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy);
  gr.addColorStop(0, g.from); gr.addColorStop(1, g.to);
  return gr;
}
function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y); ctx.arcTo(x + w, y, x + w, y + h, rr); ctx.arcTo(x + w, y + h, x, y + h, rr); ctx.arcTo(x, y + h, x, y, rr); ctx.arcTo(x, y, x + w, y, rr); ctx.closePath();
}
function drawCover(ctx: CanvasRenderingContext2D, img: CanvasImageSource, w: number, h: number, fit: "cover" | "contain", x = 0, y = 0) {
  const iw = (img as HTMLImageElement).naturalWidth || (img as HTMLCanvasElement).width || w, ih = (img as HTMLImageElement).naturalHeight || (img as HTMLCanvasElement).height || h;
  const s = fit === "cover" ? Math.max(w / iw, h / ih) : Math.min(w / iw, h / ih);
  const dw = iw * s, dh = ih * s;
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}
function shapePath(ctx: CanvasRenderingContext2D, l: ShapeLayer, w: number, h: number) {
  ctx.beginPath();
  if (l.shape === "rect") return roundRect(ctx, 0, 0, w, h, l.radius);
  if (l.shape === "ellipse") { ctx.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 2); return; }
  if (l.shape === "triangle") { ctx.moveTo(w / 2, 0); ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath(); return; }
  if (l.shape === "line") return roundRect(ctx, 0, 0, w, h, h / 2);
  if (l.shape === "star") {
    for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.4 : 1, a = -Math.PI / 2 + (i * Math.PI) / 5; const px = w / 2 + Math.cos(a) * r * (w / 2), py = h / 2 + 0.05 * h + Math.sin(a) * r * (h / 2) * 0.95; i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }
    ctx.closePath(); return;
  }
  // heart
  ctx.moveTo(w / 2, h * 0.92);
  ctx.bezierCurveTo(-w * 0.12, h * 0.5, w * 0.1, -h * 0.05, w / 2, h * 0.28);
  ctx.bezierCurveTo(w * 0.9, -h * 0.05, w * 1.12, h * 0.5, w / 2, h * 0.92);
  ctx.closePath();
}
function applyShadow(ctx: CanvasRenderingContext2D, l: Layer) {
  if (l.shadow) { ctx.shadowColor = l.shadow.color; ctx.shadowBlur = l.shadow.blur; ctx.shadowOffsetX = l.shadow.dx; ctx.shadowOffsetY = l.shadow.dy; }
}

function drawText(ctx: CanvasRenderingContext2D, l: TextLayer) {
  const { lines, lh, height } = layoutText(ctx, l);
  if (l.box) { ctx.save(); ctx.fillStyle = l.box.color; roundRect(ctx, -l.box.padX, -l.box.padY, l.w + l.box.padX * 2, height + l.box.padY * 2, l.box.radius); ctx.fill(); ctx.restore(); }
  ctx.font = fontOf(l);
  ctx.textBaseline = "middle"; ctx.textAlign = "left"; ctx.lineJoin = "round";
  lines.forEach((line, i) => {
    const w = widthOf(ctx, line, l.spacing);
    const x = l.align === "center" ? (l.w - w) / 2 : l.align === "right" ? l.w - w : 0;
    const y = lh * (i + 0.5);
    const put = (fn: "fillText" | "strokeText") => {
      if (!l.spacing) { ctx[fn](line, x, y); return; }
      let cx = x; for (const ch of line) { ctx[fn](ch, cx, y); cx += ctx.measureText(ch).width + l.spacing; }
    };
    if (l.stroke && l.stroke.width > 0) { ctx.lineWidth = l.stroke.width * 2; ctx.strokeStyle = l.stroke.color; put("strokeText"); }
    ctx.fillStyle = l.color; put("fillText");
    if (l.underline) { ctx.fillRect(x, y + l.size * 0.42, w, Math.max(2, l.size * 0.06)); }
  });
}

function drawLayer(ctx: CanvasRenderingContext2D, l: Layer, imgs: Images) {
  if (l.hidden) return;
  const b = boxOf(l);
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, l.opacity));
  ctx.translate(b.x + b.w / 2, b.y + b.h / 2);
  ctx.rotate((l.rot * Math.PI) / 180);
  ctx.translate(-b.w / 2, -b.h / 2);
  applyShadow(ctx, l);
  if (l.type === "text") drawText(ctx, l);
  else if (l.type === "shape") {
    shapePath(ctx, l, b.w, b.h);
    if (l.fill) { ctx.fillStyle = typeof l.fill === "string" ? l.fill : gradient(ctx, l.fill, b.w, b.h); ctx.fill(); }
    if (l.stroke && l.stroke.width > 0) { ctx.shadowColor = "transparent"; ctx.lineWidth = l.stroke.width; ctx.strokeStyle = l.stroke.color; ctx.lineJoin = "round"; ctx.stroke(); }
  } else if (l.type === "icon") {
    const p = iconPath(l.icon);
    if (p) { ctx.scale(b.w / 24, b.h / 24); ctx.strokeStyle = l.color; ctx.lineWidth = l.strokeWidth; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.stroke(p); }
  } else if (l.type === "image" || l.type === "logo") {
    const src = l.type === "logo" ? imgs[LOGO_SRC] : imgs[(l as ImageLayer).src];
    const radius = l.radius;
    if (src) {
      ctx.save();
      roundRect(ctx, 0, 0, b.w, b.h, radius); ctx.clip();
      ctx.shadowColor = "transparent";
      drawCover(ctx, src, b.w, b.h, l.type === "image" ? l.fit : "cover");
      ctx.restore();
    } else { ctx.fillStyle = "rgba(128,128,128,.3)"; roundRect(ctx, 0, 0, b.w, b.h, radius); ctx.fill(); }
    if (l.type === "image" && l.border && l.border.width > 0) { ctx.shadowColor = "transparent"; ctx.lineWidth = l.border.width; ctx.strokeStyle = l.border.color; roundRect(ctx, 0, 0, b.w, b.h, radius); ctx.stroke(); }
  }
  ctx.restore();
}

export function drawDoc(ctx: CanvasRenderingContext2D, doc: CardDoc, imgs: Images) {
  ctx.save();
  ctx.clearRect(0, 0, doc.w, doc.h);
  const bg = doc.bg;
  ctx.fillStyle = bg.kind === "solid" ? bg.color : gradient(ctx, bg.grad, doc.w, doc.h, bg.kind === "radial");
  ctx.fillRect(0, 0, doc.w, doc.h);
  const bgImg = bg.image ? imgs[bg.image] : undefined;
  if (bgImg) drawCover(ctx, bgImg, doc.w, doc.h, "cover");
  if (bg.overlay.opacity > 0) { ctx.globalAlpha = bg.overlay.opacity; ctx.fillStyle = bg.overlay.color; ctx.fillRect(0, 0, doc.w, doc.h); ctx.globalAlpha = 1; }
  for (const l of doc.layers) drawLayer(ctx, l, imgs);
  ctx.restore();
}

/* ───────────── images and export ───────────── */
const imgCache = new Map<string, Promise<HTMLImageElement | undefined>>();
export function loadImage(src: string): Promise<HTMLImageElement | undefined> {
  let p = imgCache.get(src);
  if (!p) {
    p = new Promise((res) => { const i = new Image(); i.decoding = "async"; i.onload = () => res(i); i.onerror = () => res(undefined); i.src = src; });
    imgCache.set(src, p);
  }
  return p;
}
export const imageSources = (doc: CardDoc) => {
  const s = new Set<string>();
  if (doc.bg.image) s.add(doc.bg.image);
  for (const l of doc.layers) { if (l.type === "image") s.add(l.src); if (l.type === "logo") s.add(LOGO_SRC); }
  return [...s];
};
export async function loadImages(doc: CardDoc): Promise<Images> {
  const out: Images = {};
  await Promise.all(imageSources(doc).map(async (s) => { out[s] = await loadImage(s); }));
  return out;
}

export async function exportCard(doc: CardDoc, opts: { width?: number; quality?: number } = {}): Promise<string> {
  await Promise.all(Object.values(FONTS).map((f) => document.fonts?.load(`700 40px ${f.css}`).catch(() => null)));
  const imgs = await loadImages(doc);
  const scale = opts.width ? opts.width / doc.w : 1;
  const c = document.createElement("canvas");
  c.width = Math.round(doc.w * scale); c.height = Math.round(doc.h * scale);
  const ctx = c.getContext("2d")!;
  ctx.scale(scale, scale);
  drawDoc(ctx, doc, imgs);
  return c.toDataURL("image/jpeg", opts.quality ?? 0.9);
}

/** A picked photo, shrunk to at most `max` px on its long side and re-encoded, so a card stays small enough to save. */
export async function shrinkImage(file: File, max = 1000, quality = 0.82): Promise<{ src: string; w: number; h: number }> {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    if (!img) throw new Error("Rasm o‘qilmadi");
    const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.round(img.naturalWidth * s), h = Math.round(img.naturalHeight * s);
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const ctx = c.getContext("2d")!; ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h); ctx.drawImage(img, 0, 0, w, h);
    return { src: c.toDataURL("image/jpeg", quality), w, h };
  } finally { URL.revokeObjectURL(url); }
}

export type { IconLayer };
