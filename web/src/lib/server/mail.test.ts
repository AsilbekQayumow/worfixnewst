/** v9: email (Resend) — escaping, header safety, the contact form's guards, and that nothing is sent without a key. */
import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { EMAIL, contactAck, contactToTeam, escapeHtml, layout, mailReady, notificationEmail, oneLine, resetEmail, sendMail, verifyEmail } from "./mail";
import { handleContact, handleMailReset, handleMailVerify } from "./v9";

const realFetch = globalThis.fetch;
let calls: { url: string; init?: RequestInit }[] = [];
beforeEach(() => {
  calls = [];
  delete process.env.RESEND_API_KEY;
  delete process.env.FIREBASE_SERVICE_ACCOUNT;
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    return Response.json({ id: "email_1" });
  }) as typeof fetch;
});
afterEach(() => { globalThis.fetch = realFetch; delete process.env.RESEND_API_KEY; });

const post = (body: unknown, ip = "203.0.113.7") => new Request("https://worfix.site/.netlify/functions/contact", { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": ip }, body: JSON.stringify(body) });
const good = { name: "Dilnoza", email: "dilnoza@example.com", message: "Salom, hamkorlik haqida yozmoqchiman.", lang: "uz" };

test("escapeHtml and oneLine neutralise markup and header injection", () => {
  assert.equal(escapeHtml(`<a href="x">&'`), "&lt;a href=&quot;x&quot;&gt;&amp;&#39;");
  assert.equal(oneLine("Hello\r\nBcc: evil@example.com"), "Hello Bcc: evil@example.com");
});

test("EMAIL accepts normal addresses and rejects lists and angle brackets", () => {
  assert.ok(EMAIL.test("a.b+c@sub.example.org"));
  for (const bad of ["a@b", "a b@c.com", "a@b.com, c@d.com", "<a@b.com>", "a@b.c", ""]) assert.ok(!EMAIL.test(bad), bad);
});

test("layout escapes everything the sender typed, in html and keeps text plain", () => {
  const { html, text } = layout({ lang: "en", title: "<b>T</b>", preheader: "p", paragraphs: ["<script>alert(1)</script>"], cta: { label: "Go", url: "https://worfix.site/?a=1&b=2" } });
  assert.ok(!html.includes("<script>") && html.includes("&lt;script&gt;"));
  assert.ok(html.includes("a=1&amp;b=2"));
  assert.ok(text.includes("https://worfix.site/?a=1&b=2"));
});

test("every email exists in all three languages with a button link", () => {
  for (const lang of ["uz", "ru", "en"] as const) {
    for (const m of [verifyEmail(lang, "https://x.test/a"), resetEmail(lang, "https://x.test/b"), contactAck(lang, "Ann", "hi there friend"), notificationEmail(lang, { title: "T", body: "B", url: "https://x.test/c" })]) {
      assert.ok(m.subject.startsWith("WORFIX") && m.html.includes(`lang="${lang}"`) && m.text.length > 20);
    }
  }
  assert.ok(contactToTeam({ name: "A\nB", email: "a@b.co", message: "m".repeat(20), lang: "ru" }).subject.indexOf("\n") < 0);
});

test("without RESEND_API_KEY nothing is sent and the functions answer 501", async () => {
  assert.equal(mailReady(), false);
  assert.deepEqual(await sendMail({ to: "a@b.co", subject: "s", html: "h", text: "t" }), { ok: false });
  assert.equal((await handleContact(post(good))).status, 501);
  assert.equal((await handleMailVerify(post({}))).status, 501);
  assert.equal((await handleMailReset(post({ email: "a@b.co" }))).status, 501);
  assert.equal(calls.length, 0);
});

test("sendMail posts to Resend with the key as a bearer token and a reply-to", async () => {
  process.env.RESEND_API_KEY = "re_test";
  const r = await sendMail({ to: "a@b.co", subject: "Hi\nthere", html: "<p>h</p>", text: "t", replyTo: "c@d.co", idempotencyKey: "k1" });
  assert.deepEqual(r, { ok: true, id: "email_1", status: 200 });
  const c = calls[0];
  assert.equal(c.url, "https://api.resend.com/emails");
  const h = c.init!.headers as Record<string, string>;
  assert.equal(h.authorization, "Bearer re_test");
  assert.equal(h["idempotency-key"], "k1");
  const body = JSON.parse(String(c.init!.body));
  assert.equal(body.subject, "Hi there");
  assert.equal(body.reply_to, "c@d.co");
  assert.match(body.from, /noreply@worfix\.site/);
});

test("contact form: validates, ignores the honeypot, sends to the team and confirms to the sender", async () => {
  process.env.RESEND_API_KEY = "re_test";
  assert.equal((await handleContact(post({ ...good, email: "nope" }))).status, 400);
  assert.equal((await handleContact(post({ ...good, message: "short" }))).status, 400);
  const bot = await handleContact(post({ ...good, website: "http://spam" }));
  assert.equal(bot.status, 200);
  assert.equal(calls.length, 0, "a honeypot hit sends nothing");
  const ok = await handleContact(post({ ...good, email: "unique1@example.com" }));
  assert.equal(ok.status, 200);
  assert.equal(calls.length, 2);
  const team = JSON.parse(String(calls[0].init!.body));
  assert.deepEqual(team.to, ["asilbekqayumov28@gmail.com"]);
  assert.equal(team.reply_to, "unique1@example.com");
  assert.deepEqual(JSON.parse(String(calls[1].init!.body)).to, ["unique1@example.com"]);
});

test("contact form: a burst from one address is stopped", async () => {
  process.env.RESEND_API_KEY = "re_test";
  const statuses: number[] = [];
  for (let i = 0; i < 5; i++) statuses.push((await handleContact(post({ ...good, email: "burst@example.com" }, "198.51.100.9"))).status);
  assert.deepEqual(statuses.slice(0, 3), [200, 200, 200]);
  assert.equal(statuses[3], 429);
});
