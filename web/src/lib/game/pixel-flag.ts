/**
 * v10: a flag the volunteer (or a group leader) draws pixel by pixel; it flies over the areas they hold.
 * Stored as one string: FLAG_W × FLAG_H characters, each a palette index 0–f.
 * v10.1: 32 × 20 pixels (was 16 × 10 — old flags are scaled up on read), and every flag must be its own:
 * one that is ≥ FLAG_MAX_SAME alike to another flag (or to an untouched starting point) is refused.
 * Shared by the browser (editor, map, demo) and the server (validation).
 */
export const FLAG_W = 32;
export const FLAG_H = 20;
export const FLAG_LEN = FLAG_W * FLAG_H;
const OLD_W = 16, OLD_H = 10;
/** share of identical pixels from which two flags count as the same */
export const FLAG_MAX_SAME = 0.9;

/** 16 colours that stay readable on both the light and the dark map. Index = the hex digit in the string. */
export const FLAG_PALETTE = [
  "#ffffff", "#1f2a24", "#16a34a", "#0b6b2f", "#86efac", "#facc15", "#f97316", "#ef4444",
  "#ec4899", "#a855f7", "#3b82f6", "#0ea5e9", "#14b8a6", "#92400e", "#9ca3af", "#fde68a",
] as const;

const RE = new RegExp(`^[0-9a-f]{${FLAG_LEN}}$`);
const RE_OLD = new RegExp(`^[0-9a-f]{${OLD_W * OLD_H}}$`);
export const isPixelFlag = (s: unknown): s is string => typeof s === "string" && RE.test(s);

/** Any stored flag (new size or the old 16 × 10) as a 32 × 20 string; null when it is not a flag. */
export function readFlag(s: unknown): string | null {
  if (isPixelFlag(s)) return s;
  if (typeof s !== "string" || !RE_OLD.test(s)) return null;
  let out = "";
  for (let y = 0; y < FLAG_H; y++) for (let x = 0; x < FLAG_W; x++) out += s[Math.floor(y / 2) * OLD_W + Math.floor(x / 2)];
  return out;
}

/** A flag must have at least two colours. */
export const pixelFlagOk = (s: string) => isPixelFlag(s) && new Set(s).size >= 2;

export const blankFlag = (c = "2") => c.repeat(FLAG_LEN);

/** Share of pixels two flags have in common (0–1). */
export function flagSame(a: string, b: string) {
  let n = 0;
  for (let i = 0; i < FLAG_LEN; i++) if (a[i] === b[i]) n++;
  return n / FLAG_LEN;
}

/** Builds a flag from (u, v) in 0–1 → palette index (sampled at each pixel's centre). */
const draw = (f: (u: number, v: number) => number) => {
  let s = "";
  for (let y = 0; y < FLAG_H; y++) for (let x = 0; x < FLAG_W; x++) s += f((x + 0.5) / FLAG_W, (y + 0.5) / FLAG_H).toString(16);
  return s;
};
const inPoly = (px: number, py: number, pts: [number, number][]) => {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};

/** Starting points in the editor (each must be changed before it can be raised). */
export const FLAG_PRESETS: { id: string; data: string }[] = [
  { id: "leaf", data: draw((u, v) => {
    const x = (u - 0.5) * 1.6, y = v - 0.5;
    const a = -0.5, rx = x * Math.cos(a) - y * Math.sin(a), ry = x * Math.sin(a) + y * Math.cos(a);
    if ((rx * rx) / 0.2 + (ry * ry) / 0.035 < 1) return Math.abs(ry) < 0.025 ? 3 : 4;
    return 2;
  }) },
  { id: "stripes", data: draw((_u, v) => (v < 0.32 ? 2 : v < 0.36 ? 7 : v < 0.64 ? 0 : v < 0.68 ? 7 : 10)) },
  { id: "heart", data: draw((u, v) => {
    const x = (u - 0.5) * 2.6, y = (0.46 - v) * 2.4;
    return (x * x + y * y - 1) ** 3 - x * x * y * y * y < 0 ? 7 : 0;
  }) },
  { id: "star", data: draw((u, v) => {
    const pts: [number, number][] = [];
    for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + (k * Math.PI) / 5, r = k % 2 ? 0.17 : 0.42; pts.push([0.5 + (r * Math.cos(a)) / 1.6, 0.53 + r * Math.sin(a)]); }
    return inPoly(u, v, pts) ? 5 : 3;
  }) },
  { id: "checks", data: draw((u, v) => ((Math.floor(u * 8) + Math.floor(v * 5)) % 2 ? 1 : 0)) },
  { id: "sun", data: draw((u, v) => {
    const r = Math.hypot((u - 0.5) * 1.6, v - 0.45);
    if (v > 0.8) return Math.floor(u * 16) % 2 ? 11 : 12;
    return r < 0.18 ? 5 : r < 0.24 ? 6 : 11;
  }) },
];

export interface FlagEntry { id: string; name: string; data: string }

/** The flag this one is too close to (another flag or an untouched starting point), or null when it is its own. */
export function flagClash(data: string, others: FlagEntry[], selfIds: string[] = []) {
  let worst: { id: string; name: string; same: number } | null = null;
  const all: FlagEntry[] = [...FLAG_PRESETS.map((p) => ({ id: `preset:${p.id}`, name: `preset:${p.id}`, data: p.data })), ...others];
  for (const o of all) {
    if (selfIds.includes(o.id)) continue;
    const d = readFlag(o.data);
    if (!d) continue;
    const same = flagSame(data, d);
    if (same >= FLAG_MAX_SAME && (!worst || same > worst.same)) worst = { id: o.id, name: o.name, same };
  }
  if (!worst) return null;
  // pixels still to change so the two differ by more than 1 − FLAG_MAX_SAME
  const need = Math.max(1, Math.floor((worst.same - FLAG_MAX_SAME) * FLAG_LEN) + 1);
  return { ...worst, need };
}

/** An SVG of the flag (crisp pixels); `cell` is the pixel size in px. */
export function pixelFlagSvg(raw: string, cell = 2) {
  const s = readFlag(raw);
  if (!s) return "";
  const w = FLAG_W * cell, h = FLAG_H * cell;
  let rects = "";
  for (let y = 0; y < FLAG_H; y++) {
    // merge runs of the same colour on a row: fewer elements, no hairline seams
    let x = 0;
    while (x < FLAG_W) {
      const c = s[y * FLAG_W + x];
      let n = 1;
      while (x + n < FLAG_W && s[y * FLAG_W + x + n] === c) n++;
      rects += `<rect x="${x * cell}" y="${y * cell}" width="${n * cell}" height="${cell}" fill="${FLAG_PALETTE[parseInt(c, 16)]}"/>`;
      x += n;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" shape-rendering="crispEdges">${rects}</svg>`;
}

/** Draws the flag onto a 2D canvas at (x, y) with the given pixel size. */
export function drawFlag(ctx: CanvasRenderingContext2D, raw: string, x: number, y: number, cell: number) {
  const s = readFlag(raw);
  if (!s) return;
  for (let j = 0; j < FLAG_H; j++) for (let i = 0; i < FLAG_W; i++) {
    ctx.fillStyle = FLAG_PALETTE[parseInt(s[j * FLAG_W + i], 16)];
    ctx.fillRect(x + i * cell, y + j * cell, cell + 0.5, cell + 0.5);
  }
}

/** Flood fill from (x, y) with colour c. */
export function fillFlag(s: string, x: number, y: number, c: string) {
  const a = s.split("");
  const from = a[y * FLAG_W + x];
  if (from === c) return s;
  const stack = [[x, y]];
  while (stack.length) {
    const [px, py] = stack.pop()!;
    if (px < 0 || py < 0 || px >= FLAG_W || py >= FLAG_H) continue;
    const i = py * FLAG_W + px;
    if (a[i] !== from) continue;
    a[i] = c;
    stack.push([px + 1, py], [px - 1, py], [px, py + 1], [px, py - 1]);
  }
  return a.join("");
}

/** Sets the pixels a square brush of `size` covers at (x, y); `mirror` repeats it on the other half. */
export function stamp(s: string, x: number, y: number, c: string, size = 1, mirror = false) {
  const a = s.split("");
  const put = (px: number, py: number) => { if (px >= 0 && py >= 0 && px < FLAG_W && py < FLAG_H) a[py * FLAG_W + px] = c; };
  for (let dy = 0; dy < size; dy++) for (let dx = 0; dx < size; dx++) {
    put(x + dx, y + dy);
    if (mirror) put(FLAG_W - 1 - (x + dx), y + dy);
  }
  return a.join("");
}
