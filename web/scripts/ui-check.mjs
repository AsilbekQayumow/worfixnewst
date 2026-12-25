/**
 * v12: the phone check that runs before every deploy (.github/workflows/deploy.yml).
 * Opens every page of the demo build at 360 px (light) and 390 px (dark) as a volunteer, an organization,
 * an admin and a visitor, and fails when something is broken on a phone:
 *   • the page scrolls sideways, or an element sits off the screen
 *   • text spills out of a button or a tab
 *   • a page throws a JavaScript error
 * Smaller things (tiny text, small tap targets) are printed as warnings.
 *
 *   node scripts/ui-check.mjs [base-url]     (default http://localhost:3000; the app must run in demo mode)
 */
import { chromium } from "playwright";

const B = process.argv[2] ?? "http://localhost:3000";
const ROLES = { volunteer: ["vol@demo.worfix.uz", "Volunteer-1"], organization: ["org@demo.worfix.uz", "Organizer-1"], admin: ["admin@demo.worfix.uz", "Moderator-1"] };
const PAGES = {
  public: ["/", "/missions", "/organizations", "/contact", "/verify", "/login", "/register", "/forgot-password"],
  volunteer: ["/app", "/app/map", "/app/missions", "/app/explore", "/app/friends", "/app/groups", "/app/chat", "/app/chat?tab=play", "/app/chat?tab=groups", "/app/notifications", "/app/profile", "/app/rating", "/app/settings", "/app/shop", "/app/signals", "/app/diary", "/app/play", "/app/wrapped", "/app/flags", "/app/issues", "/app/issues?new=1", "/app/trees", "/app/trees?new=1"],
  organization: ["/org", "/org/missions", "/org/missions/new", "/org/review", "/org/profile", "/org/settings", "/org/volunteers", "/org/chat", "/org/notifications", "/org/issues"],
  admin: ["/admin", "/admin?tab=moderation&sub=reports", "/admin?tab=moderation&sub=errors", "/admin?tab=moderation&sub=issues", "/admin/chat", "/admin/notifications", "/admin/settings"],
};
// decorative pieces that may overflow on purpose
const ALLOW = [/tm-sleigh/, /mapx-dock-stat/];

function check() {
  const bad = [], warn = [];
  const vw = innerWidth;
  const vis = (e) => { const s = getComputedStyle(e); const b = e.getBoundingClientRect(); return s.visibility !== "hidden" && s.display !== "none" && +s.opacity > 0.05 && b.width > 0 && b.height > 0; };
  const name = (e) => `${e.tagName.toLowerCase()}.${String(e.className?.baseVal ?? e.className).split(" ").filter(Boolean).slice(0, 2).join(".")} "${(e.innerText || e.getAttribute("aria-label") || "").replace(/\s+/g, " ").trim().slice(0, 32)}"`;
  if (document.documentElement.scrollWidth > vw + 1) bad.push(`page scrolls sideways (${document.documentElement.scrollWidth} > ${vw})`);
  const clipped = (e) => { for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) if (/(auto|scroll|hidden|clip)/.test(getComputedStyle(p).overflowX)) return true; return false; };
  for (const e of document.querySelectorAll("body *")) {
    if (e.closest(".maplibregl-map, svg, canvas, [aria-hidden=true]") || !vis(e)) continue;
    const r = e.getBoundingClientRect();
    if ((r.right > vw + 1 || r.left < -1) && r.width < vw * 3 && !clipped(e) && getComputedStyle(e).position !== "fixed") bad.push(`off screen: ${name(e)} [${Math.round(r.left)}..${Math.round(r.right)}]`);
  }
  for (const e of document.querySelectorAll("button, a.btn, .btn, [role=tab]")) {
    if (!vis(e) || e.closest(".maplibregl-marker")) continue;
    const r = e.getBoundingClientRect();
    if ((r.height < 28 || r.width < 28) && !e.closest(".maplibregl-ctrl")) warn.push(`small tap target: ${name(e)} ${Math.round(r.width)}x${Math.round(r.height)}`);
    // text that is cut on purpose (an ellipsis or a line clamp inside the button) does not count
    const walk = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
    let spill = false;
    for (let n; !spill && (n = walk.nextNode());) {
      let cut = false;
      for (let a = n.parentElement; a && a !== e; a = a.parentElement) if (getComputedStyle(a).overflow !== "visible") { cut = true; break; }
      if (cut) continue;
      const rg = document.createRange(); rg.selectNodeContents(n);
      for (const t of rg.getClientRects()) { if (t.width < 1) continue; if (t.left < r.left - 1.5 || t.right > r.right + 1.5 || t.top < r.top - 3 || t.bottom > r.bottom + 3) { spill = true; break; } }
    }
    if (spill) bad.push(`text spills out of ${name(e)}`);
  }
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = tw.nextNode());) {
    const el = n.parentElement; if (!n.textContent.trim() || !el || !vis(el) || el.closest(".maplibregl-map, svg")) continue;
    if (parseFloat(getComputedStyle(el).fontSize) < 10) warn.push(`tiny text: ${name(el)}`);
  }
  return { bad: [...new Set(bad)], warn: [...new Set(warn)] };
}

const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
let failures = 0, warnings = 0;
for (const [w, theme] of [[360, "light"], [390, "dark"]]) {
  for (const role of Object.keys(PAGES)) {
    const ctx = await browser.newContext({ viewport: { width: w, height: 780 }, isMobile: true, hasTouch: true, colorScheme: theme, locale: "uz-UZ", permissions: ["geolocation"], geolocation: { latitude: 39.6478, longitude: 66.9712 } });
    await ctx.addInitScript((th) => { try { localStorage.setItem("worfix.map.intro2", "1"); localStorage.setItem("worfix.theme", th); } catch { /* */ } }, theme);
    const p = await ctx.newPage();
    const errs = [];
    p.on("pageerror", (e) => errs.push(e.message.slice(0, 200)));
    if (role !== "public") {
      await p.goto(B + "/login"); await p.waitForTimeout(2500);
      await p.fill("input[autocomplete=username]", ROLES[role][0]); await p.fill("input[type=password]", ROLES[role][1]);
      await p.locator("form button[type=submit]").click(); await p.waitForTimeout(3000);
    }
    for (const path of PAGES[role]) {
      errs.length = 0;
      try {
        await p.goto(B + path, { waitUntil: "domcontentloaded" });
        await p.waitForTimeout(path.includes("map") ? 6000 : 2000);
        const r = await p.evaluate(check);
        const bad = r.bad.filter((x) => !ALLOW.some((a) => a.test(x))).concat(errs.map((e) => `page error: ${e}`));
        for (const x of bad) console.log(`✖ ${w}px ${theme} ${role} ${path}: ${x}`);
        for (const x of r.warn) console.log(`⚠ ${w}px ${theme} ${role} ${path}: ${x}`);
        failures += bad.length; warnings += r.warn.length;
      } catch (e) { console.log(`✖ ${w}px ${role} ${path}: did not open (${e.message.slice(0, 120)})`); failures++; }
    }
    await ctx.close();
  }
}
await browser.close();
console.log(`\n${failures ? "✖" : "✓"} phone check: ${failures} problem(s), ${warnings} warning(s)`);
process.exit(failures ? 1 : 0);
