import { test } from "node:test";
import assert from "node:assert/strict";
import { isExpired, planExpired } from "./expire";
import type { Mission } from "../domain/types";

const NOW = Date.parse("2026-12-13T08:00:00Z");
const m = (o: Partial<Mission>) => ({ id: "m1", organizationId: "o1", status: "published", isDemo: false, date: "2026-12-10T09:00:00Z", duration: 120, ...o }) as Mission;

test("a mission expires only a day after its event has ended", () => {
  assert.equal(isExpired(m({}), NOW), true);
  assert.equal(isExpired(m({ date: "2026-12-12T10:00:00Z", duration: 120 }), NOW), false); // ended 12:00 yesterday + 24h = still today
  assert.equal(isExpired(m({ date: "2026-12-20T09:00:00Z" }), NOW), false);
  assert.equal(isExpired(m({ date: "not a date" }), NOW), false);
});

test("empty expired missions are removed; ones with people are closed, never deleted", () => {
  const p = planExpired([m({ id: "a" }), m({ id: "b" }), m({ id: "c", status: "pending_review" })], new Set(["b"]), NOW);
  assert.deepEqual(p.remove.map((x) => x.id), ["a", "c"]);
  assert.deepEqual(p.close.map((x) => x.id), ["b"]);
});

test("demo, agent, draft, closed, cancelled and future missions are left alone", () => {
  const p = planExpired([
    m({ id: "demo", isDemo: true }), m({ id: "agent", source: "agent" }), m({ id: "draft", status: "draft" }),
    m({ id: "closed", status: "closed" }), m({ id: "cancelled", status: "cancelled" }), m({ id: "future", date: "2026-12-30T09:00:00Z" }),
  ], new Set(), NOW);
  assert.equal(p.remove.length + p.close.length, 0);
});
