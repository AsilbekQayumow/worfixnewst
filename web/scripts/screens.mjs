/**
 * Design review helper: screenshots every page of the demo build at phone and desktop size, light and dark,
 * and lists low-contrast text and page errors. Output goes to ./screens (uploaded as a CI artifact).
 *   node scripts/screens.mjs [base-url]
 */
import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";

const B = process.argv[2] ?? "http://localhost:3000";
const OUT = "screens";
mkdirSync(OUT, { recursive: true });
const ROLES = { volunteer: ["vol@demo.worfix.uz", "Volunteer-1"], organization: ["org@demo.worfix.uz", "Organizer-1"], admin: ["admin@demo.worfix.uz", "Moderator-1"] };
const PAGES = {
  public: ["/", "/missions", "/organizations", "/contact", "/verify", "/login", "/register", "/forgot-password"],
  volunteer: ["/app", "/app/map", "/app/missions", "/app/explore", "/app/friends", "/app/groups", "/app/chat", "/app/chat?tab=play", "/app/chat?tab=groups", "/app/rooms", "/app/notifications", "/app/profile", "/app/rating", "/app/settings", "/app/shop", "/app/signals", "/app/diary", "/app/play", "/app/wrapped", "/app/flags", "/app/newyear", "/app/onboarding", "/app/people", "/app/search", "/app/emergency"],
  organization: ["/org", "/org/missions", "/org/missions/new", "/org/review", "/org/profile", "/org/settings", "/org/volunteers", "/org/chat", "/org/notifications"],
  admin: ["/admin", "/admin?tab=moderation&sub=reports", "/admin/chat", "/admin/settings"],
};
const SIZES = [["m", 390, 844, true], ["d", 1440, 900, false]];
const only = process.env.ONLY ? new RegExp(process.env.ONLY) : null;

function contrast() {
  const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const parse = (s) => { const m = s.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { c: p.slice(0, 3), a: p.length > 3 ? p[3] : 1 }; };
  const bgOf = (el) => { for (let e = el; e; e = e.parentElement) { const cs = getComputedStyle(e); if (cs.backgroundImage !== "none" && !/^url/.test(cs.backgroundImage) && e !== document.documentElement && e !== document.body) return null; const p = parse(cs.backgroundColor); if (p && p.a > 0.85) return p.c; } const p = parse(getComputedStyle(document.body).backgroundColor); return p && p.a > 0.5 ? p.c : [255, 255, 255]; };
  const vis = (e) => { const s = getComputedStyle(e); const b = e.getBoundingClientRect(); return s.visibility !== "hidden" && s.display !== "none" && +s.opacity > 0.3 && b.width > 0 && b.height > 0; };
  const low = [];
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const seen = new Set();
  for (let n; (n = tw.nextNode());) {
    const el = n.parentElement; const tx = n.textContent.trim();
    if (!tx || !el || seen.has(el) || !vis(el) || el.closest("svg, .maplibregl-map, [aria-hidden=true]")) continue;
    seen.add(el);
    const cs = getComputedStyle(el); const fg = parse(cs.color); if (!fg || fg.a < 0.3) continue;
    const bg = bgOf(el); if (!bg) continue;
    const L1 = lum(fg.c), L2 = lum(bg); const r = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
    const big = parseFloat(cs.fontSize) >= 18.6 || (parseFloat(cs.fontSize) >= 14 && +cs.fontWeight >= 700);
    if (r < (big ? 3 : 4.5)) low.push(`${r.toFixed(2)} ${el.tagName.toLowerCase()}.${String(el.className).split(" ")[0]} "${tx.slice(0, 30)}" ${cs.color} on rgb(${bg.join(",")})`);
  }
  return low.slice(0, 25);
}

const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const report = [];
for (const [sz, w, h, mobile] of SIZES) for (const theme of ["light", "dark"]) for (const role of Object.keys(PAGES)) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: mobile, hasTouch: mobile, colorScheme: theme, locale: "uz-UZ", permissions: ["geolocation"], geolocation: { latitude: 39.6478, longitude: 66.9712 }, deviceScaleFactor: 1 });
  await ctx.addInitScript((th) => { try { localStorage.setItem("worfix.map.intro2", "1"); localStorage.setItem("worfix.theme", th); localStorage.setItem("worfix.promo.app", "done"); localStorage.setItem("worfix.music", "off"); localStorage.setItem("worfix.lang", "uz"); localStorage.setItem("worfix.tour", "1"); } catch { /* */ } }, theme);
  const p = await ctx.newPage();
  const errs = [];
  p.on("pageerror", (e) => errs.push(e.message.slice(0, 200)));
  p.on("console", (m) => { if (m.type() === "error") errs.push("console: " + m.text().slice(0, 160)); });
  if (role !== "public") {
    await p.goto(B + "/login"); await p.waitForTimeout(2500);
    await p.fill("input[autocomplete=username]", ROLES[role][0]); await p.fill("input[type=password]", ROLES[role][1]);
    await p.locator("form button[type=submit]").click(); await p.waitForTimeout(3000);
  }
  for (const path of PAGES[role]) {
    const name = `${sz}-${theme}-${role}-${path.replace(/[/?=&]+/g, "_").replace(/^_|_$/g, "") || "home"}`;
    if (only && !only.test(name)) continue;
    errs.length = 0;
    try {
      await p.goto(B + path, { waitUntil: "domcontentloaded" });
      await p.waitForTimeout(path.includes("map") ? 6000 : 2500);
      await p.evaluate(async () => { const h = document.documentElement.scrollHeight; for (let y = 0; y < h; y += innerHeight * 0.7) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 180)); } scrollTo(0, 0); await new Promise((r) => setTimeout(r, 400)); });
      const low = await p.evaluate(contrast);
      await p.screenshot({ path: `${OUT}/${name}.jpg`, type: "jpeg", quality: 62, fullPage: !path.includes("map") && !path.includes("chat") });
      report.push({ name, errors: [...errs], low });
    } catch (e) { report.push({ name, errors: ["did not open: " + e.message.slice(0, 120)], low: [] }); }
  }
  await ctx.close();
}
// first-visit cards and the reward screen
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, colorScheme: "light", locale: "uz-UZ" });
  await ctx.addInitScript(() => { localStorage.setItem("worfix.lang", "uz"); localStorage.setItem("worfix.promo.app", "done"); localStorage.setItem("worfix.music", "off"); });
  const p = await ctx.newPage();
  await p.goto(B + "/login"); await p.waitForTimeout(2500);
  await p.fill("input[autocomplete=username]", ROLES.volunteer[0]); await p.fill("input[type=password]", ROLES.volunteer[1]);
  await p.locator("form button[type=submit]").click(); await p.waitForTimeout(3000);
  await p.goto(B + "/app/onboarding"); await p.waitForTimeout(2500);
  await p.screenshot({ path: `${OUT}/x-tour-1.jpg`, type: "jpeg", quality: 70 });
  for (let i = 2; i <= 3; i++) { await p.locator(".tour button").last().click().catch(() => {}); await p.waitForTimeout(900); await p.screenshot({ path: `${OUT}/x-tour-${i}.jpg`, type: "jpeg", quality: 70 }); }
  await ctx.close();
}
writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 1));
await browser.close();
console.log("done", report.length);
