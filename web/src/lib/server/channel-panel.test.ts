import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { buttonUrl, captionHtml, run, verifyInitData, LIMITS } from "./channel-panel";
import type { Firestore } from "./firestore-rest";

const TOKEN = "123456:TEST-token";
const NOW = 1_800_000_000;
function sign(fields: Record<string, string>, token = TOKEN) {
  const check = Object.entries(fields).map(([k, v]) => `${k}=${v}`).sort().join("\n");
  const secret = createHmac("sha256", "WebAppData").update(token).digest();
  const hash = createHmac("sha256", secret).update(check).digest("hex");
  return new URLSearchParams({ ...fields, hash }).toString();
}
const user = JSON.stringify({ id: 4242, first_name: "A" });

test("initData: valid signature passes; wrong token, tampering, stale and future dates fail", () => {
  const raw = sign({ auth_date: String(NOW - 60), user, query_id: "q" });
  assert.deepEqual(verifyInitData(raw, TOKEN, NOW), { userId: 4242 });
  assert.equal(verifyInitData(raw, "999:other", NOW), null);
  assert.equal(verifyInitData(raw.replace("4242", "1"), TOKEN, NOW), null);
  assert.equal(verifyInitData(raw.replace(/hash=[a-f0-9]+/, "hash=" + "0".repeat(64)), TOKEN, NOW), null);
  assert.equal(verifyInitData(sign({ auth_date: String(NOW - LIMITS.initAgeSec - 10), user }), TOKEN, NOW), null);
  assert.equal(verifyInitData(sign({ auth_date: String(NOW + 4000), user }), TOKEN, NOW), null);
  assert.equal(verifyInitData("", TOKEN, NOW), null);
  assert.equal(verifyInitData(raw, "", NOW), null);
  assert.equal(verifyInitData("auth_date=1&hash=zz", TOKEN, NOW), null);
});

test("caption formatting: bold, italic, strike; everything else escaped; visible length", () => {
  const c = captionHtml("**Salom** __dunyo__ ~~eski~~ <script> & #worfix");
  assert.equal(c.html, "<b>Salom</b> <i>dunyo</i> <s>eski</s> &lt;script&gt; &amp; #worfix");
  assert.equal(c.length, "Salom dunyo eski <script> & #worfix".length);
});

test("button links: site paths and https only", () => {
  process.env.NEXT_PUBLIC_SITE_URL = "https://worfix.site";
  assert.match(buttonUrl("/missions") ?? "", /^https?:\/\/[^/]+\/missions$/);
  assert.equal(buttonUrl("https://example.com/a"), "https://example.com/a");
  assert.equal(buttonUrl("//evil.com"), null);
  assert.equal(buttonUrl("http://example.com"), null);
  assert.equal(buttonUrl("javascript:alert(1)"), null);
});

type Doc = Record<string, unknown>;
class FakeDb {
  data = new Map<string, Doc>();
  doc(path: string) {
    const db = this;
    return { path,
      async get() { const v = db.data.get(path); return { id: path.split("/").pop()!, exists: v !== undefined, data: () => v }; },
      async set(d: Doc) { db.data.set(path, d); } };
  }
  collection(name: string) {
    const db = this;
    const q = { limit: () => q, async get() { const docs = [...db.data.entries()].filter(([k]) => k.startsWith(`${name}/`)).map(([k, d]) => ({ id: k.split("/")[1], data: () => d })); return { docs, size: docs.length }; } };
    return q;
  }
  batch() {
    const db = this; const ops: (() => void)[] = [];
    const b = { delete(r: { path: string }) { ops.push(() => db.data.delete(r.path)); return b; }, async commit() { ops.forEach((f) => f()); } };
    return b;
  }
}
const asDb = (f: FakeDb) => f as unknown as Firestore;
const doc = JSON.stringify({ v: 1, w: 1080, h: 1080, bg: { kind: "solid" }, layers: [] });
const JPEG = "data:image/jpeg;base64,/9j/4AAQ";

test("save → list → get → delete round trip; documents and images are validated", async () => {
  const db = new FakeDb();
  const bad = await run(asDb(db), 1, { action: "save", name: "x", docJson: "{}", jpeg: JPEG, thumb: JPEG });
  assert.equal(bad.status, 400);
  assert.equal((await run(asDb(db), 1, { action: "save", docJson: doc, jpeg: "data:image/png;base64,AA", thumb: JPEG })).status, 400);
  assert.equal((await run(asDb(db), 1, { action: "save", docJson: doc, jpeg: JPEG, thumb: "data:image/jpeg;base64," + "A".repeat(LIMITS.thumb) })).status, 400);

  const saved = await (await run(asDb(db), 7, { action: "save", name: "  Birinchi  ", docJson: doc, jpeg: JPEG, thumb: JPEG })).json() as { ok: boolean; id: string };
  assert.ok(saved.ok && /^[a-z0-9]{12}$/.test(saved.id));
  assert.equal((db.data.get(`channelCards/${saved.id}`) as { name: string }).name, "Birinchi");
  assert.equal((db.data.get(`channelCardImages/${saved.id}`) as { jpeg: string }).jpeg, JPEG);

  const again = await (await run(asDb(db), 7, { action: "save", id: saved.id, name: "Yangilandi", docJson: doc, jpeg: JPEG, thumb: JPEG })).json() as { id: string };
  assert.equal(again.id, saved.id, "saving with an id updates the same card");
  assert.equal(db.data.size, 2);

  const list = await (await run(asDb(db), 7, { action: "list" })).json() as { cards: { id: string; name: string }[] };
  assert.deepEqual(list.cards.map((c) => c.name), ["Yangilandi"]);
  const got = await (await run(asDb(db), 7, { action: "get", id: saved.id })).json() as { docJson: string };
  assert.equal(got.docJson, doc);
  assert.equal((await run(asDb(db), 7, { action: "get", id: "nope" })).status, 404);

  assert.equal((await run(asDb(db), 7, { action: "delete", id: saved.id })).status, 200);
  assert.equal(db.data.size, 0);
});

test("post refuses a too-long caption, a bad button link and a missing picture before touching Telegram", async () => {
  const db = new FakeDb();
  delete process.env.TELEGRAM_CHANNEL_ID;
  assert.equal((await run(asDb(db), 1, { action: "post", to: "channel", jpeg: JPEG })).status, 400, "channel not set up");
  assert.equal((await run(asDb(db), 1, { action: "post", to: "me", id: "abcdef123456" })).status, 400, "no picture saved");
  assert.equal((await run(asDb(db), 1, { action: "post", to: "me", jpeg: JPEG, caption: "a".repeat(1025) })).status, 400);
  assert.equal((await run(asDb(db), 1, { action: "post", to: "me", jpeg: JPEG, button: { text: "Bos", url: "http://x.uz" } })).status, 400);
  assert.equal((await run(asDb(db), 1, { action: "nothing" })).status, 400);
});
