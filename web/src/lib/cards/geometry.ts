/** Pure geometry for the card editor: hit-testing, handles, resizing a rotated box, snapping. */
import type { Box } from "./render";

export type Handle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w" | "rot";
export const HANDLES: Exclude<Handle, "rot">[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
const SIGN: Record<Exclude<Handle, "rot">, [number, number]> = { nw: [-1, -1], n: [0, -1], ne: [1, -1], e: [1, 0], se: [1, 1], s: [0, 1], sw: [-1, 1], w: [-1, 0] };
const rad = (d: number) => (d * Math.PI) / 180;

export const center = (b: Box) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
export function rotate(px: number, py: number, deg: number) {
  const c = Math.cos(rad(deg)), s = Math.sin(rad(deg));
  return { x: px * c - py * s, y: px * s + py * c };
}
/** Is the point inside the (rotated) box? `pad` widens the hit area for thin layers. */
export function hit(b: Box, rot: number, x: number, y: number, pad = 0) {
  const c = center(b);
  const p = rotate(x - c.x, y - c.y, -rot);
  return Math.abs(p.x) <= b.w / 2 + pad && Math.abs(p.y) <= b.h / 2 + pad;
}
/** World position of a handle (rot = the rotate knob above the top edge). */
export function handlePoint(b: Box, rot: number, h: Handle, knob = 40) {
  const c = center(b);
  const [sx, sy] = h === "rot" ? [0, -1] : SIGN[h];
  const local = h === "rot" ? { x: 0, y: -b.h / 2 - knob } : { x: (sx * b.w) / 2, y: (sy * b.h) / 2 };
  const r = rotate(local.x, local.y, rot);
  return { x: c.x + r.x, y: c.y + r.y };
}
export interface ResizeResult { box: Box; scale: number }
/**
 * Drags `handle` by (dx, dy) in world space. The opposite side/corner stays where it is.
 * `ratio` keeps the aspect ratio on a corner. `scale` is the new width / old width, for text sizing.
 */
export function resize(b: Box, rot: number, handle: Exclude<Handle, "rot">, dx: number, dy: number, ratio: boolean, min = 24, lockH = false): ResizeResult {
  const [sx, sy] = SIGN[handle];
  const d = rotate(dx, dy, -rot);
  let w = sx ? Math.max(min, b.w + sx * d.x) : b.w;
  let h = sy && !lockH ? Math.max(min, b.h + sy * d.y) : b.h;
  if (ratio && sx && sy) { const k = Math.max(w / b.w, h / b.h); w = Math.max(min, b.w * k); h = Math.max(min, b.h * k); }
  const o = rotate((sx * (w - b.w)) / 2, (sy * (h - b.h)) / 2, rot);
  const c = center(b);
  return { box: { x: c.x + o.x - w / 2, y: c.y + o.y - h / 2, w, h }, scale: w / b.w };
}
/** The rotation (degrees) that points the knob at the pointer, snapped to 15° near multiples. */
export function angleTo(b: Box, x: number, y: number, snap = true) {
  const c = center(b);
  let a = (Math.atan2(y - c.y, x - c.x) * 180) / Math.PI + 90;
  a = ((a % 360) + 360) % 360;
  if (a > 180) a -= 360;
  if (snap) { const m = Math.round(a / 15) * 15; if (Math.abs(a - m) < 4) a = m; }
  return Math.round(a * 10) / 10;
}

export interface Guides { x: number[]; y: number[] }
/** Moves a box by (dx, dy) and snaps its edges/centre to the canvas and to the other boxes. */
export function snapMove(b: Box, dx: number, dy: number, others: Box[], cw: number, ch: number, threshold: number) {
  let nx = b.x + dx, ny = b.y + dy;
  const guides: Guides = { x: [], y: [] };
  const xs = [0, cw / 2, cw, ...others.flatMap((o) => [o.x, o.x + o.w / 2, o.x + o.w])];
  const ys = [0, ch / 2, ch, ...others.flatMap((o) => [o.y, o.y + o.h / 2, o.y + o.h])];
  const best = (vals: number[], pos: number, size: number) => {
    let bestD = threshold + 1, shift = 0, line = NaN;
    for (const target of vals) for (const edge of [pos, pos + size / 2, pos + size]) { const d = Math.abs(target - edge); if (d < bestD) { bestD = d; shift = target - edge; line = target; } }
    return bestD <= threshold ? { shift, line } : null;
  };
  const sxr = best(xs, nx, b.w); if (sxr) { nx += sxr.shift; guides.x.push(sxr.line); }
  const syr = best(ys, ny, b.h); if (syr) { ny += syr.shift; guides.y.push(syr.line); }
  return { x: nx, y: ny, guides };
}
