/**
 * Draws the branded fallback cards for the Telegram channel: public/channel/<pool>-<n>.jpg
 * from src/lib/server/channel-cards.json (pool → [{icon, title}]).
 * Icons are lucide line icons; point LUCIDE_ICONS at a folder of lucide-static/icons (npm i lucide-static).
 * Run: LUCIDE_ICONS=/path/to/lucide-static/icons PLAYWRIGHT=/path/to/playwright/index.mjs node scripts/channel-cards.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const icons = process.env.LUCIDE_ICONS;
if (!icons) throw new Error("LUCIDE_ICONS is not set");
const { chromium } = await import(process.env.PLAYWRIGHT || "playwright");
const spec = JSON.parse(fs.readFileSync(path.join(root, "src/lib/server/channel-cards.json"), "utf8"));
const logo = "data:image/png;base64," + fs.readFileSync(path.join(root, "public/icons/icon-512.png")).toString("base64");

/** Brand greens: a few gradient pairs so a feed of cards does not look like one card repeated. */
const GRADS = [["#086B2E", "#4DAA27"], ["#0b6b34", "#5fb42b"], ["#07612e", "#3fa23a"], ["#0a6a3f", "#6bb83a"], ["#0d6a2b", "#52a82e"], ["#075a2c", "#2f9a45"], ["#0a6b4b", "#3aa96a"], ["#06552a", "#46a233"]];
const out = path.join(root, "public/channel");
fs.mkdirSync(out, { recursive: true });

const svgInner = (name) => {
  const f = path.join(icons, `${name}.svg`);
  if (!fs.existsSync(f)) throw new Error(`no icon ${name}`);
  return fs.readFileSync(f, "utf8").replace(/^[\s\S]*?<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");
};
const hash = (s) => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };

const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
let n = 0;
for (const [pool, cards] of Object.entries(spec.pools)) {
  for (let i = 0; i < cards.length; i++) {
    const { icon, title } = cards[i];
    const h = hash(`${pool}-${i}`);
    const [a, c] = GRADS[h % GRADS.length];
    const layout = h % 3; // 0 icon right, 1 icon left, 2 icon behind the title
    const angle = 100 + (h % 8) * 15;
    const big = layout === 2;
    const iconCss = layout === 0 ? "right:130px;top:190px;width:400px;height:400px" : layout === 1 ? "left:110px;top:190px;width:400px;height:400px" : "right:80px;top:120px;width:560px;height:560px;opacity:.16";
    const textCss = layout === 1 ? "right:96px;bottom:110px;text-align:right" : "left:96px;bottom:110px";
    const logoCss = layout === 1 ? "right:96px;top:90px" : "left:96px;top:90px";
    const blob1 = h % 2 ? "right:-140px;top:-160px" : "left:-160px;top:-140px";
    const blob2 = h % 2 ? "left:-200px;bottom:-260px" : "right:-220px;bottom:-240px";
    const size = title.length > 22 ? 78 : title.length > 14 ? 88 : 96;
    await p.setContent(`<body style="margin:0;width:1280px;height:720px;position:relative;overflow:hidden;font-family:'Helvetica Neue',Arial,sans-serif;background:linear-gradient(${angle}deg,${a},${c})">
  <div style="position:absolute;${blob1};width:620px;height:620px;border-radius:50%;background:rgba(255,255,255,.08)"></div>
  <div style="position:absolute;${blob2};width:640px;height:640px;border-radius:50%;background:rgba(255,255,255,.06)"></div>
  <div style="position:absolute;${logoCss};display:flex;align-items:center;gap:22px"><img src="${logo}" style="width:84px;height:84px;border-radius:22px"><span style="color:#fff;font-weight:800;font-size:44px;letter-spacing:2px">WORFIX</span></div>
  <svg viewBox="0 0 24 24" style="position:absolute;${iconCss}" fill="none" stroke="#fff" stroke-width="${big ? 0.8 : 1.1}" stroke-linecap="round" stroke-linejoin="round" ${big ? "" : 'opacity=".95"'}>${svgInner(icon)}</svg>
  <div style="position:absolute;${textCss};color:#fff;max-width:${layout === 1 ? 640 : 760}px"><div style="font-size:30px;opacity:.85;letter-spacing:1px">WORFIX · ko‘ngillilik</div><div style="font-size:${size}px;font-weight:800;line-height:1.08;margin-top:10px">${title}</div></div></body>`);
    await p.screenshot({ path: path.join(out, `${pool}-${i + 1}.jpg`), type: "jpeg", quality: 80 });
    n++;
  }
}
await b.close();
console.log(`${n} cards in ${out}`);
