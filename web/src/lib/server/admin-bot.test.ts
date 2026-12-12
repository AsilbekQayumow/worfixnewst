import { test } from "node:test";
import assert from "node:assert/strict";
import { adminMenu, summaryText, runAdminWatch, heartbeatAgeMin } from "./admin-bot";
import type { Firestore } from "./firestore-rest";

type Doc = Record<string, unknown>;
class FakeDb {
  data = new Map<string, Doc>();
  doc(path: string) { const db = this; return { path, async get() { const v = db.data.get(path); return { exists: v !== undefined, data: () => v }; }, async set(d: Doc) { db.data.set(path, d); } }; }
  collection(name: string, f: [string, string, unknown][] = []) {
    const db = this;
    const q = { where: (a: string, op: string, v: unknown) => db.collection(name, [...f, [a, op, v]]), limit: () => q,
      async get() { const docs = [...db.data.entries()].filter(([k]) => k.startsWith(`${name}/`)).filter(([, d]) => f.every(([a, op, v]) => op === "==" ? d[a] === v : op === ">=" ? String(d[a]) >= String(v) : true)).map(([k, d]) => ({ id: k.split("/")[1], data: () => d })); return { docs, size: docs.length }; } };
    return q;
  }
}
const asDb = (f: FakeDb) => f as unknown as Firestore;

test("summary marks empty queues with a tick and shows counts", () => {
  const t = summaryText({ orgs: 0, reports: 2, orders: 0, reviews: 5 });
  assert.match(t, /✅ Yangi tashkilotlar: <b>0<\/b>/);
  assert.match(t, /🚩 Ochiq shikoyatlar: <b>2<\/b>/);
  assert.equal(adminMenu({ orgs: 1, reports: 0, orders: 0, reviews: 0 }).inline_keyboard.flat().length, 8);
});

test("the cron writes a heartbeat, and /health can read its age", async () => {
  const db = new FakeDb();
  assert.equal(await heartbeatAgeMin(asDb(db)), null);
  const now = Date.parse("2026-12-12T10:00:00Z");
  await runAdminWatch(asDb(db), now);
  assert.equal(await heartbeatAgeMin(asDb(db), now + 20 * 60_000), 20);
  assert.deepEqual((db.data.get("channelState/watch") as { seen: unknown }).seen, { orgs: 0, reports: 0, orders: 0, reviews: 0 });
});
