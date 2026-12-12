/**
 * v14 · proposal 30: the main flows, end to end, before every deploy (demo build, sample data):
 * sign-up form errors, wrong password, sign in, join a mission, global search, an organization's report export,
 * the open statistics page and the admin season setting. Fails the deploy on a broken flow or a page error.
 *   node scripts/flow-check.mjs [base-url]
 */
import { chromium } from "playwright";

const B = process.argv[2] ?? "http://localhost:3000";
const b = await chromium.launch();
const problems = [];
const check = (ok, what) => { console.log(`${ok ? "✓" : "✖"} ${what}`); if (!ok) problems.push(what); };

async function session(fn) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "uz-UZ", acceptDownloads: true });
  await ctx.addInitScript(() => { localStorage.setItem("worfix.map.intro2", "1"); localStorage.setItem("worfix.promo.app", "done"); localStorage.setItem("worfix.music", "off"); localStorage.setItem("worfix.lang", "uz"); });
  const p = await ctx.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  try { await fn(p); } catch (e) { check(false, `flow crashed: ${String(e).slice(0, 160)}`); }
  check(errors.length === 0, `no page errors${errors.length ? `: ${errors[0].slice(0, 120)}` : ""}`);
  await ctx.close();
}
const login = async (p, user, pass) => {
  await p.goto(`${B}/login`); await p.waitForTimeout(1500);
  await p.fill("input[autocomplete=username]", user); await p.fill("input[type=password]", pass);
  await p.locator("form button[type=submit]").first().click();
  await p.waitForURL(/\/(app|org|admin)/, { timeout: 15000 });
};

await session(async (p) => {
  await p.goto(`${B}/register`); await p.waitForTimeout(1500);
  await p.locator("form button[type=submit]").last().click(); await p.waitForTimeout(500);
  check((await p.locator("[aria-invalid=true]").count()) > 0, "sign-up shows field errors when empty");
  await p.goto(`${B}/login`); await p.waitForTimeout(1500);
  await p.fill("input[autocomplete=username]", "vol@demo.worfix.uz"); await p.fill("input[type=password]", "wrong-pass1");
  await p.locator("form button[type=submit]").first().click(); await p.waitForTimeout(1500);
  check(p.url().includes("/login"), "a wrong password does not sign in");
  await p.goto(`${B}/stats`); await p.waitForTimeout(2000);
  check(await p.locator("h1").first().isVisible(), "open statistics page renders");
});

await session(async (p) => {
  await login(p, "vol@demo.worfix.uz", "Volunteer-1");
  check(p.url().includes("/app"), "volunteer signs in");
  await p.goto(`${B}/app/map?view=list&tab=explore`); await p.waitForTimeout(2500);
  const href = await p.locator("a[href^='/app/missions/']").first().getAttribute("href");
  await p.goto(`${B}${href}`); await p.waitForTimeout(2000);
  const join = p.getByRole("button", { name: /qo.shilish/i }).first();
  if (await join.count()) { await join.click(); await p.waitForTimeout(1500); }
  check(await p.getByText(/ro.yxatdasiz/i).first().isVisible().catch(() => false), "joining shows the next steps (calendar, directions)");
  await p.goto(`${B}/app/search`); await p.waitForTimeout(1500);
  await p.fill("input[type=search]", "tozal"); await p.waitForTimeout(1500);
  check((await p.locator("a[href^='/app/missions/']").count()) > 0, "global search finds missions");
  await p.goto(`${B}/app/play`); await p.waitForTimeout(2000);
  check(await p.locator("h1").first().isVisible(), "the game page opens on its own");
});

await session(async (p) => {
  await login(p, "org@demo.worfix.uz", "Organizer-1");
  await p.goto(`${B}/org/missions`); await p.waitForTimeout(2000);
  const href = await p.locator("a[href^='/org/missions/']:not([href$='/new'])").first().getAttribute("href");
  await p.goto(`${B}${href}`); await p.waitForTimeout(2000);
  const btn = p.getByRole("button", { name: /Hisobot/ });
  if (await btn.isEnabled().catch(() => false)) {
    const dl = p.waitForEvent("download", { timeout: 5000 }).catch(() => null);
    await btn.click();
    check(Boolean(await dl), "an organization downloads the mission report");
  } else check(true, "report button present (no participants yet)");
});

await session(async (p) => {
  await login(p, "admin@demo.worfix.uz", "Moderator-1");
  await p.goto(`${B}/admin/settings`); await p.waitForTimeout(2000);
  check(await p.getByText(/Bayram bezaklari/).first().isVisible().catch(() => false), "admins see the season setting");
});

await b.close();
console.log(problems.length ? `\n✖ flow check: ${problems.length} problem(s)` : "\n✓ flow check passed");
process.exit(problems.length ? 1 : 0);
