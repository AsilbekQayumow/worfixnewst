import { test } from "node:test";
import assert from "node:assert/strict";
import { missionDraft, uzDate } from "./channel";
import type { Mission } from "../domain/types";

test("uzDate is Tashkent time in Uzbek", () => {
  assert.equal(uzDate("2026-12-14T04:30:00Z"), "14 dekabr, 09:30");
  assert.equal(uzDate("nope"), "");
});

test("a mission draft carries the facts and a link, nothing about people", async () => {
  delete process.env.GEMINI_API_KEY;
  const m = { id: "m1", title: "Sohilni tozalash", location: "Anhor bo‘yi", date: "2026-12-14T04:30:00Z", capacity: 20, participantsCount: 12, rewardXP: 40, rewardPoints: 15, duration: 120, category: "community", description: "Birgalikda tozalaymiz" } as Mission;
  const d = await missionDraft(m);
  assert.equal(d.id, "m_m1");
  assert.equal(d.link, "/missions/m1");
  assert.match(d.text, /Sohilni tozalash/);
  assert.match(d.text, /8 ta bo‘sh/);
  assert.match(d.text, /09:30/);
  assert.match(d.text, /<b>Sohilni tozalash<\/b>/);
  assert.match(d.photo ?? "", /^\/channel\/community-\d+\.jpg$/);
  assert.ok(d.text.length <= 1024);
});

test("a long description is trimmed so the photo caption never passes 1024 characters, and HTML is escaped", async () => {
  delete process.env.GEMINI_API_KEY;
  const m = { id: "m2", title: "A <b> & B", location: "X", date: "2026-12-14T04:30:00Z", capacity: 20, participantsCount: 1, rewardXP: 40, rewardPoints: 15, category: "water", duration: 90, description: "uzun matn ".repeat(300) } as Mission;
  const d = await missionDraft(m);
  assert.ok(d.text.length <= 1024, String(d.text.length));
  assert.match(d.text, /A &lt;b&gt; &amp; B/);
  assert.match(d.photo ?? "", /^\/channel\/water-\d+\.jpg$/);
});

/* ───────────── drafts that show people, and the job ───────────── */
import { genImage, imageProblem, pickCard, linkUrl, pollDraft, reminderDraft, resultDraft, runChannelJob, spotlightDraft } from "./channel";
import type { Firestore } from "./firestore-rest";

type Doc = Record<string, unknown>;
class FakeDb {
  data = new Map<string, Doc>();
  set(path: string, d: Doc) { this.data.set(path, d); return this; }
  doc(path: string) {
    const db = this;
    return { path, get id() { return path.split("/").pop()!; },
      async get() { const v = db.data.get(path); return { id: path.split("/").pop()!, exists: v !== undefined, data: () => v }; },
      async set(d: Doc) { db.data.set(path, d); }, async update(d: Doc) { db.data.set(path, { ...(db.data.get(path) ?? {}), ...d }); } };
  }
  collection(name: string, filters: [string, string, unknown][] = [], max = Infinity) {
    const db = this;
    return {
      where: (f: string, op: string, v: unknown) => db.collection(name, [...filters, [f, op, v]], max),
      limit: (n: number) => db.collection(name, filters, n),
      async get() {
        const docs = [...db.data.entries()].filter(([k]) => k.startsWith(`${name}/`) && k.split("/").length === 2)
          .filter(([, d]) => filters.every(([f, op, v]) => op === "==" ? d[f] === v : op === "in" ? (v as unknown[]).includes(d[f]) : true))
          .slice(0, max).map(([k, d]) => ({ id: k.split("/")[1], exists: true, data: () => d }));
        return { docs, size: docs.length, empty: docs.length === 0 };
      },
    };
  }
}
const asDb = (f: FakeDb) => f as unknown as Firestore;
const NOW = Date.parse("2026-12-12T10:00:00Z");
const IMG = "data:image/jpeg;base64,/9j/4AAQ";
const person = (id: string, extra: Doc = {}): Doc => ({ id, fullName: `Ko‘ngilli ${id}`, username: id, role: "volunteer", status: "active", level: 3, xp: 500, totalVolunteerHours: 12, birthYear: 1998, channelOk: true, ...extra });
const sub = (id: string, userId: string, missionId: string): Doc => ({ id, userId, missionId, verificationStatus: "approved", reviewedAt: "2026-12-10T10:00:00Z", timestamp: "2026-12-10T09:00:00Z", images: [{ dataUrl: IMG }], grant: { hours: 3, impact: { "@bags": 2 }, xp: 10, points: 5 } });
const mission = (extra: Doc = {}): Mission => ({ id: "m1", organizationId: "o1", title: "Sohilni tozalash", location: "Anhor", category: "water", capacity: 20, participantsCount: 3, duration: 120, rewardXP: 40, rewardPoints: 15, description: "Birgalikda tozalaymiz va sohilni ozoda qilamiz", status: "published", isDemo: false, date: new Date(NOW + 20 * 3_600_000).toISOString(), deadline: new Date(NOW + 21 * 3_600_000).toISOString(), createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-01T00:00:00Z", impactMetrics: [], ...extra }) as unknown as Mission;

test("links carry the post id so sign-ups can be counted", () => {
  assert.equal(linkUrl({ id: "m_abc-1", link: "/missions/abc-1" }), "https://worfix.site/missions/abc-1?utm_source=telegram&utm_medium=channel&utm_campaign=m_abc-1");
  assert.equal(linkUrl({ id: "p_1", link: null }), null);
});

test("a result needs the organization's permission and shows only photos of adults who agreed", async () => {
  delete process.env.GEMINI_API_KEY;
  const db = new FakeDb();
  db.set("users/a", person("a")).set("users/kid", person("kid", { birthYear: 2012 })).set("users/c", person("c", { channelOk: false }));
  for (const [i, u] of ["a", "kid", "c"].entries()) db.set(`submissions/s${i}`, sub(`s${i}`, u, "m1"));
  assert.equal(await resultDraft(asDb(db), mission({ channelOk: false }), NOW), null, "no permission, no post");
  const d = (await resultDraft(asDb(db), mission({ channelOk: true, status: "closed" }), NOW))!;
  assert.equal(d.albumData?.length, 1, "only the adult who agreed");
  assert.match(d.text, /3 ta ko‘ngilli/);
  assert.match(d.text, /6 qop chiqindi/);
  assert.ok(d.text.length <= 1024);
  db.set("submissions/s3", sub("s3", "a", "m2"));
  assert.equal(await resultDraft(asDb(db), mission({ id: "m2", channelOk: true }), NOW), null, "fewer than 3 approved, no post");
});

test("the volunteer of the week is an adult who agreed, and not the one named last week", async () => {
  delete process.env.GEMINI_API_KEY;
  const db = new FakeDb();
  db.set("users/a", person("a")).set("users/kid", person("kid", { birthYear: 2012 })).set("users/no", person("no", { channelOk: false })).set("users/b", person("b", { fullName: "Bobur" }));
  for (let i = 0; i < 5; i++) { db.set(`submissions/k${i}`, sub(`k${i}`, "kid", "m1")); db.set(`submissions/n${i}`, sub(`n${i}`, "no", "m1")); }
  db.set("submissions/a1", sub("a1", "a", "m1")); db.set("submissions/a2", sub("a2", "a", "m1")); db.set("submissions/b1", sub("b1", "b", "m1"));
  const first = (await spotlightDraft(asDb(db), "k", null, NOW))!;
  assert.equal(first.userId, "a");
  assert.match(first.draft.text, /Ko‘ngilli a/);
  const second = (await spotlightDraft(asDb(db), "k2", "a", NOW))!;
  assert.equal(second.userId, "b");
  assert.equal(await spotlightDraft(asDb(new FakeDb()), "k3", null, NOW), null);
});

test("a poll rotates and a last-places reminder names the places left", () => {
  assert.notEqual(pollDraft("a", 0).poll?.question, pollDraft("b", 1).poll?.question);
  assert.ok((pollDraft("a", 0).poll?.options.length ?? 0) >= 2);
  const r = reminderDraft(mission({ capacity: 20, participantsCount: 15 }));
  assert.match(r.text, /faqat 5 ta joy qoldi/);
  assert.equal(r.id, "r_m1");
});

test("the job: new mission and a last-places reminder go to the admin with buttons; nothing reaches the channel", async () => {
  delete process.env.GEMINI_API_KEY; delete process.env.TELEGRAM_CHANNEL_AUTO;
  process.env.TELEGRAM_BOT_TOKEN = "t"; process.env.TELEGRAM_CHANNEL_ID = "@worfix_test";
  const calls: { method: string; chat: unknown; body: string }[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string, init?: { body?: unknown }) => {
    const body = typeof init?.body === "string" ? init.body : "";
    calls.push({ method: String(url).split("/").pop()!, chat: body ? (JSON.parse(body) as { chat_id?: unknown }).chat_id : null, body });
    return Response.json({ ok: true, result: { photo: [{ file_id: "F1" }] } });
  }) as typeof fetch;
  try {
    const db = new FakeDb();
    db.set("channelState/main", { startedAt: "2026-12-01T00:00:00Z" });
    db.set("users/admin", person("admin", { role: "admin", telegramChatId: 777, channelOk: false }));
    db.set("missions/m1", mission({ participantsCount: 15, publishedAt: "2026-12-11T00:00:00Z" }) as unknown as Doc);
    const out = await runChannelJob(NOW, asDb(db));
    assert.equal((out as { admins: number }).admins, 1);
    assert.ok(calls.length >= 1 && calls.every((c) => c.chat === 777), "only the admin's chat was written to");
    assert.ok(calls.some((c) => c.body.includes("ch:post:m_m1")));
    assert.equal((db.data.get("channelDrafts/m_m1") as { status: string }).status, "sent");
    assert.equal((db.data.get("channelDrafts/m_m1") as { photoId?: string }).photoId, "F1", "the picture's file_id is kept");
  } finally { globalThis.fetch = realFetch; }
});

/* ───────────── pictures: FLUX first, branded cards ───────────── */
test("FLUX picture comes from the AI binding; a failing binding without Gemini reports the reason", async () => {
  const g = globalThis as { __worfixAI?: unknown };
  process.env.TELEGRAM_CHANNEL_AI_IMAGES = "1";
  delete process.env.GEMINI_API_KEY;
  g.__worfixAI = { run: async () => ({ image: Buffer.from("jpegbytes").toString("base64") }) };
  const ok = await genImage("a green park");
  assert.equal(ok?.mime, "image/jpeg");
  assert.equal(new TextDecoder().decode(ok?.bytes), "jpegbytes");
  assert.equal(imageProblem(), "");
  g.__worfixAI = { run: async () => { throw new Error("limit"); } };
  assert.equal(await genImage("a green park"), null);
  assert.match(imageProblem(), /FLUX: limit/);
  delete g.__worfixAI;
  assert.equal(await genImage("x"), null);
  assert.match(imageProblem(), /AI binding yo‘q/);
});

test("every branded card exists on disk and pickCard varies by seed", async () => {
  const fs = await import("node:fs");
  const spec = JSON.parse(fs.readFileSync(new URL("./channel-cards.json", import.meta.url), "utf8")) as { pools: Record<string, unknown[]> };
  let total = 0;
  for (const [pool, list] of Object.entries(spec.pools)) for (let i = 1; i <= list.length; i++) { total++; assert.ok(fs.existsSync(new URL(`../../../public/channel/${pool}-${i}.jpg`, import.meta.url)), `${pool}-${i}`); }
  assert.ok(total >= 100, String(total));
  const seen = new Set(Array.from({ length: 40 }, (_, i) => pickCard("environment", `m${i}`)));
  assert.ok(seen.size >= 5, String(seen.size));
  assert.equal(pickCard("nope", "x"), "/channel/generic.jpg");
});

test("AI pictures are off unless TELEGRAM_CHANNEL_AI_IMAGES=1", async () => {
  delete process.env.TELEGRAM_CHANNEL_AI_IMAGES;
  (globalThis as { __worfixAI?: unknown }).__worfixAI = { run: async () => ({ image: "AAAA" }) };
  assert.equal(await genImage("x"), null);
  assert.match(imageProblem(), /o‘chirilgan/);
  delete (globalThis as { __worfixAI?: unknown }).__worfixAI;
});
