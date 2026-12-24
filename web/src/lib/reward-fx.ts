/**
 * The reward show, drawn on one full-screen canvas: a 3D chest (a rendered sequence) falls, lands, strains, bursts open, throws
 * Fixcoins and flag pixels, and the coins then fly into the counter. Time is counted in seconds from the first frame.
 */
import { buzz } from "./fx";

export const CHEST = { src: "/brand/o/chest-open.webp", cols: 5, n: 14, w: 446, h: 496 };
export const COIN = { src: "/brand/o/coin-spin.webp", n: 16, s: 96 };
const load = (src: string) => new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
let ready: Promise<[HTMLImageElement, HTMLImageElement]> | null = null;
/** Fetches the pictures ahead of time, so the first chest opens without a wait. */
export const preloadReward = () => (ready ??= Promise.all([load(CHEST.src), load(COIN.src)]).catch((e) => { ready = null; throw e; }));

interface Coin { x: number; y: number; vx: number; vy: number; s: number; f: number; vf: number; born: number; home: number; hx?: number; hy?: number; dead?: boolean }
interface Bit { x: number; y: number; vx: number; vy: number; r: number; vr: number; s: number; c: string; life: number }
interface Puff { x: number; y: number; vx: number; r: number; t: number }

const BITS = ["#ffffff", "#ffd84d", "#9bd5ff", "#ffa995", "#bdf078", "#cfc0ff"];
const spring = (t: number, f = 3.2, d = 6) => Math.exp(-d * t) * Math.cos(t * f * Math.PI * 2);

export async function playReward(canvas: HTMLCanvasElement, o: {
  /** where the chest stands and where the coins go */
  stand: () => DOMRect | undefined; counter: () => DOMRect | undefined; coins: number; big: boolean; onLand: () => void; onCoin: () => void;
}) {
  const [chest, coin] = await preloadReward();
  const g = canvas.getContext("2d")!;
  const k = Math.min(2, window.devicePixelRatio || 1);
  let W = 0, H = 0;
  const size = () => { W = window.innerWidth; H = window.innerHeight; canvas.width = W * k; canvas.height = H * k; };
  size(); window.addEventListener("resize", size);
  let coins: Coin[] = [], bits: Bit[] = [], puffs: Puff[] = [];
  let t = 0, last = 0, raf = 0, openAt = -1, landed = false, waves = 0, over = false;
  const R = Math.random;

  const throwCoins = (x: number, y: number, n: number, power: number) => {
    for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + (R() - 0.5) * 1.15, v = power * (0.62 + R() * 0.5); coins.push({ x: x + (R() - 0.5) * 60, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, s: 26 + R() * 22, f: R() * 16, vf: 14 + R() * 18, born: t, home: 0.95 + R() * 0.75 }); }
  };
  const throwBits = (x: number, y: number, n: number, power: number) => {
    for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + (R() - 0.5) * 2.3, v = power * (0.4 + R() * 0.75); bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: R() * 6, vr: (R() - 0.5) * 12, s: 7 + R() * 9, c: BITS[(R() * BITS.length) | 0], life: 1.7 + R() * 1.1 }); }
  };

  const frame = (now: number) => {
    const dt = last ? Math.min(0.034, (now - last) / 1000) : 0.016; last = now; t += dt;
    g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, W, H);
    const r = o.stand();
    if (!r) { raf = requestAnimationFrame(frame); return; }
    const cx = r.left + r.width / 2, foot = r.bottom, ch = r.height * 1.16, cw = (ch * CHEST.w) / CHEST.h;
    const reach = Math.min(1180, H * 1.28);
    // where the chest is now
    let y = 0, sx = 1, sy = 1, rot = 0, fr = 0;
    const FALL = 0.5;
    if (t < FALL) { const p = t / FALL; y = -(foot + ch * 0.3) * (1 - p * p); rot = (1 - p) * -0.35; sy = 1 + 0.12 * p; sx = 1 - 0.07 * p; }
    else {
      if (!landed) { landed = true; buzz(24); o.onLand(); for (let i = 0; i < 14; i++) { const side = i % 2 ? 1 : -1; puffs.push({ x: cx + side * cw * (0.26 + R() * 0.08), y: foot - ch * 0.05 - R() * 16, vx: side * (90 + R() * 240), r: 8 + R() * 14, t: 0 }); } }
      const s = spring(t - FALL); sy = 1 - 0.24 * s; sx = 1 + 0.17 * s;
    }
    if (openAt < 0 && t > 0.95) { // something inside wants out
      const p = Math.min(1, (t - 0.95) / 1.15), beat = Math.max(0, Math.sin(t * 15)) * p;
      rot = Math.sin(t * 47) * 0.045 * p; y = -beat * 16; sy = 1 + beat * 0.05 - p * 0.04; sx = 1 - beat * 0.03 + p * 0.03;
    }
    if (openAt >= 0) {
      const q = t - openAt;
      if (q < 0.09) { sy = 1 - 0.2 * (q / 0.09); sx = 1 + 0.13 * (q / 0.09); }
      else {
        const s = spring(q - 0.09, 2.4, 4.6); sy = 1 + 0.24 * s; sx = 1 - 0.13 * s; y = -Math.max(0, Math.sin(Math.min(1, (q - 0.09) / 0.42) * Math.PI)) * 46;
        fr = Math.min(CHEST.n - 1, Math.floor(((q - 0.09) / 0.36) * CHEST.n));
        const mouth = foot - ch * 0.5;
        if (waves === 0) { waves = 1; if (o.coins) throwCoins(cx, mouth, o.big ? 34 : 22, reach); throwBits(cx, mouth, o.big ? 130 : 90, reach * 0.95); }
        if (waves === 1 && q > 0.36) { waves = 2; if (o.coins) throwCoins(cx, mouth, o.big ? 20 : 12, reach * 0.86); throwBits(cx, mouth, 50, reach * 0.8); }
        if (waves === 2 && q > 0.66 && o.big) { waves = 3; if (o.coins) throwCoins(cx, mouth, 16, reach * 0.95); throwBits(cx, mouth, 70, reach); }
        if (q > 1.4) y = Math.sin((q - 1.4) * 2.1) * 4 - 0;
      }
    }
    // dust, shadow, chest
    for (const p of puffs) { p.t += dt; p.x += p.vx * dt * Math.exp(-p.t * 4); const a = Math.max(0, 1 - p.t / 0.55); g.globalAlpha = Math.min(1, a * 1.6); g.fillStyle = "#fff"; g.beginPath(); g.arc(p.x, p.y - p.t * 16, p.r * (0.5 + p.t) * Math.sqrt(a), 0, 7); g.fill(); }
    puffs = puffs.filter((p) => p.t < 0.55);
    const near = Math.max(0.15, 1 + y / (H * 0.6));
    g.globalAlpha = 0.2 * near; g.fillStyle = "#04130b"; g.beginPath(); g.ellipse(cx, foot - ch * 0.075, cw * 0.36 * near, ch * 0.045 * near, 0, 0, 7); g.fill(); g.globalAlpha = 1;
    g.save(); g.translate(cx, foot + y - ch * 0.06); g.rotate(rot); g.scale(sx, sy);
    g.drawImage(chest, (fr % CHEST.cols) * CHEST.w, Math.floor(fr / CHEST.cols) * CHEST.h, CHEST.w, CHEST.h, -cw / 2, -ch * 0.94, cw, ch);
    g.restore();
    // flag pixels
    for (const b of bits) {
      b.vy += 1150 * dt; const d = Math.exp(-dt * (b.vy > 0 ? 2.6 : 0.9)); b.vx *= d; b.vy *= d; b.x += (b.vx + Math.sin(b.r * 1.7) * 40) * dt; b.y += b.vy * dt; b.r += b.vr * dt; b.life -= dt;
      g.save(); g.globalAlpha = Math.min(1, Math.max(0, b.life * 2)); g.translate(b.x, b.y); g.rotate(b.r); g.scale(1, Math.cos(b.r * 2.3)); g.fillStyle = b.c; g.fillRect(-b.s / 2, -b.s / 2, b.s, b.s); g.restore();
    }
    bits = bits.filter((b) => b.life > 0 && b.y < H + 40);
    // coins: up, down, a bounce, then home to the counter
    const goal = o.counter();
    for (const c of coins) {
      const age = t - c.born;
      if (goal && age > c.home) {
        c.hx ??= c.x; c.hy ??= c.y;
        const p = Math.min(1, (age - c.home) / 0.48), e = p * p * (3 - 2 * p), gx = goal.left + goal.width / 2, gy = goal.top + goal.height / 2;
        c.x = c.hx + (gx - c.hx) * e; c.y = c.hy + (gy - c.hy) * e - Math.sin(p * Math.PI) * 90; c.s *= p > 0.7 ? 1 - dt * 3 : 1;
        if (p >= 1) { c.dead = true; o.onCoin(); }
      } else {
        c.vy += 1500 * dt; c.x += c.vx * dt; c.y += c.vy * dt;
        if (c.y > H - 24 && c.vy > 0) { c.y = H - 24; c.vy *= -0.5; c.vx *= 0.8; }
        if (c.x < 16 || c.x > W - 16) { c.vx *= -0.7; c.x = Math.min(W - 16, Math.max(16, c.x)); }
      }
      c.f = (c.f + c.vf * dt) % COIN.n;
      g.drawImage(coin, Math.floor(c.f) * COIN.s, 0, COIN.s, COIN.s, c.x - c.s / 2, c.y - c.s / 2, c.s, c.s);
    }
    coins = coins.filter((c) => !c.dead);
    if (!over) raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  return {
    open: () => { if (openAt < 0) openAt = t < 0.5 ? (t = 0.5) : t; },
    stop: () => { over = true; cancelAnimationFrame(raf); window.removeEventListener("resize", size); },
  };
}
