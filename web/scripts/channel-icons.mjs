/**
 * Builds src/lib/cards/icons.json for the card editor: each lucide icon as ONE svg path string (circles, rects,
 * lines… converted), so the editor can draw it with Path2D. Groups are in Uzbek.
 * Run: LUCIDE_ICONS=/path/to/lucide-static/icons node scripts/channel-icons.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = process.env.LUCIDE_ICONS;
if (!dir) throw new Error("LUCIDE_ICONS is not set");

const GROUPS = {
  "Tabiat": "trees leaf sprout mountain tent sun flower-2 flower wind bird tree-deciduous tree-pine cloud cloud-sun cloud-rain snowflake moon sunrise sunset rainbow globe earth flame mountain-snow leafy-green clover shell umbrella thermometer-sun",
  "Odamlar": "users user user-round smile heart handshake heart-handshake hand-heart hand baby accessibility person-standing footprints thumbs-up hand-helping megaphone party-popper laugh",
  "Hayvonlar": "paw-print dog cat bird fish bone rabbit turtle bug squirrel snail origami",
  "Ta’lim": "book-open graduation-cap pencil library lightbulb school languages brain presentation book-heart notebook-pen book backpack ruler calculator microscope",
  "Suv va energiya": "droplet droplets waves sailboat cloud-rain glass-water shower-head plug-zap battery-charging zap sun-medium recycle trash-2 package shirt cup-soda newspaper shopping-bag shopping-basket utensils train-front bike bus car-front",
  "Vaqt va joy": "clock hourglass bell-ring alarm-clock ticket calendar-days calendar-check map-pin map house building-2 compass navigation route flag signpost",
  "Yutuq": "trophy medal award crown star badge-check flame rocket target gauge sparkles gift circle-check list-checks trending-up chart-column chart-line chart-pie vote scale",
  "Belgilar": "heart check x plus minus arrow-right arrow-left arrow-up arrow-down arrow-up-right chevron-right quote message-circle message-circle-question messages-square circle-help info triangle-alert shield shield-check lock share-2 link camera image phone mail at-sign hash qr-code",
  "Shakllar": "circle square triangle hexagon octagon diamond pentagon shapes",
};
const attr = (s, n) => { const m = new RegExp(`\\s${n}="([^"]*)"`).exec(s); return m ? m[1] : null; };
const f = (n) => Math.round(n * 1000) / 1000;
function toPath(svg) {
  const parts = [];
  for (const m of svg.matchAll(/<(path|circle|ellipse|rect|line|polyline|polygon)\b([^>]*?)\/?>/g)) {
    const [, tag, a] = m;
    const A = (n) => Number(attr(a, n) ?? 0);
    if (tag === "path") parts.push(attr(a, "d"));
    else if (tag === "circle") { const [x, y, r] = [A("cx"), A("cy"), A("r")]; parts.push(`M${f(x - r)} ${f(y)}a${r} ${r} 0 1 0 ${f(2 * r)} 0a${r} ${r} 0 1 0 ${f(-2 * r)} 0`); }
    else if (tag === "ellipse") { const [x, y, rx, ry] = [A("cx"), A("cy"), A("rx"), A("ry")]; parts.push(`M${f(x - rx)} ${f(y)}a${rx} ${ry} 0 1 0 ${f(2 * rx)} 0a${rx} ${ry} 0 1 0 ${f(-2 * rx)} 0`); }
    else if (tag === "rect") {
      const [x, y, w, h] = [A("x"), A("y"), A("width"), A("height")]; const r = Math.min(Number(attr(a, "rx") ?? attr(a, "ry") ?? 0), w / 2, h / 2);
      parts.push(r ? `M${f(x + r)} ${y}h${f(w - 2 * r)}a${r} ${r} 0 0 1 ${r} ${r}v${f(h - 2 * r)}a${r} ${r} 0 0 1 ${-r} ${r}h${f(-(w - 2 * r))}a${r} ${r} 0 0 1 ${-r} ${-r}v${f(-(h - 2 * r))}a${r} ${r} 0 0 1 ${r} ${-r}z` : `M${x} ${y}h${w}v${h}h${-w}z`);
    } else if (tag === "line") parts.push(`M${A("x1")} ${A("y1")}L${A("x2")} ${A("y2")}`);
    else { const pts = (attr(a, "points") ?? "").trim().split(/[\s,]+/).map(Number); let d = ""; for (let i = 0; i + 1 < pts.length; i += 2) d += `${i ? "L" : "M"}${pts[i]} ${pts[i + 1]}`; parts.push(d + (tag === "polygon" ? "z" : "")); }
  }
  return parts.join("");
}
const groups = []; const paths = {}; const missing = [];
for (const [name, list] of Object.entries(GROUPS)) {
  const names = [];
  for (const n of [...new Set(list.split(/\s+/))]) {
    const file = path.join(dir, `${n}.svg`);
    if (!fs.existsSync(file)) { missing.push(n); continue; }
    paths[n] ??= toPath(fs.readFileSync(file, "utf8")); names.push(n);
  }
  groups.push({ name, icons: names });
}
// every icon the 102 cards use must be there too
const spec = JSON.parse(fs.readFileSync(path.join(here, "../src/lib/server/channel-cards.json"), "utf8"));
for (const cards of Object.values(spec.pools)) for (const { icon } of cards) if (!paths[icon]) paths[icon] = toPath(fs.readFileSync(path.join(dir, `${icon}.svg`), "utf8"));
fs.writeFileSync(path.join(here, "../src/lib/cards/icons.json"), JSON.stringify({ groups, paths }));
console.log(`${Object.keys(paths).length} icons, missing: ${missing.join(" ") || "none"}`);
