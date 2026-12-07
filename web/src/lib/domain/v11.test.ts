import assert from "node:assert/strict";
import test from "node:test";
import { fairplayOutcome, fairplayScore, trackStats } from "./fairplay";
import { centerOf, decodeShape, encodeShape, loopAround, type TracePoint } from "./territory";
import { runCapture, type CaptureDB } from "../game/capture";
import { cleanCaptureInput } from "../server/v11";
import type { Submission, Territory, UserProfile } from "./types";

// 14:00 in Tashkent (09:00 UTC), far from the night hours
const NOON = Date.parse("2026-12-07T09:00:00Z");
const C = { lat: 39.6542, lng: 66.9597 };

/** A real-looking walk: jittered steps and fixes, at walking pace. */
function walk(center = C, r = 160, start = NOON - 15 * 60_000): TracePoint[] {
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  return loopAround(center, r, 60, start, 5.5, 0.08).map((p, i) => ({
    lat: p.lat + (rnd() - 0.5) * 0.00004, lng: p.lng + (rnd() - 0.5) * 0.00004, t: p.t + Math.round((rnd() - 0.5) * 3000) + i, acc: 4 + rnd() * 8,
  }));
}

test("v11 fair play: an honest walk passes; teleports, generated routes, bad clocks and a still phone do not", () => {
  const honest = trackStats(walk(), { source: "app", steps: 1300, motion: { windows: 600, still: 40 }, now: NOON });
  const ok = fairplayScore(honest);
  assert.deepEqual(ok.flags, [], `honest walk flagged: ${ok.flags}`);
  assert.equal(fairplayOutcome(honest, ok.score).blocked, false);
  assert.equal(fairplayOutcome(honest, ok.score).mayTake, true);

  // a teleport in the middle
  const tp = walk();
  tp[30] = { ...tp[30], lat: tp[30].lat + 0.01 };
  const jump = trackStats(tp, { source: "app", steps: 1300, now: NOON });
  assert.ok(jump.jumps >= 1);
  assert.ok(fairplayScore(jump).flags.includes("jump"));

  // a perfectly regular route (a script, not a person)
  const gen = loopAround(C, 160, 60, NOON - 10 * 60_000, 5.5, 0).map((p) => ({ ...p, acc: 5 }));
  const synth = trackStats(gen, { source: "app", steps: 1300, now: NOON });
  assert.equal(synth.synthetic, true);

  // replayed from last week, or from the future
  assert.ok(fairplayScore(trackStats(walk(C, 160, NOON - 7 * 86_400_000), { source: "app", now: NOON })).flags.includes("clock"));
  assert.ok(fairplayScore(trackStats(walk(C, 160, NOON + 3_600_000), { source: "app", now: NOON })).flags.includes("clock"));
  const back = walk(); [back[10], back[11]] = [back[11], back[10]];
  assert.ok(trackStats(back, { source: "app", now: NOON }).clockBad);

  // the dot walked a kilometre while the phone lay on a table
  const still = trackStats(walk(), { source: "app", steps: null, motion: { windows: 600, still: 590 }, now: NOON });
  const s = fairplayScore(still);
  assert.ok(s.flags.includes("still"));
  // a fake GPS app also tends to report a perfect fix every time
  const perfect = trackStats(walk().map((p) => ({ ...p, acc: 1 })), { source: "app", now: NOON });
  assert.ok(perfect.accuracyFlat);
  // two signs together reject the walk (shadow mode is off)
  const both = fairplayScore({ ...still, jumps: 1 });
  assert.equal(fairplayOutcome(still, both.score).blocked, true);
});

const person = (id: string, extra: Partial<UserProfile> = {}) => ({
  id, fullName: id.toUpperCase(), role: "volunteer", status: "active", notifyPrefs: {}, look: null, ...extra,
}) as unknown as UserProfile;

function world(): CaptureDB {
  return { users: [person("me"), person("bob")], territories: [], territoryCaptures: [], walks: [], feed: [], missions: [], groups: [], groupMessages: [], notifications: [], audits: [], submissions: [] };
}
function areaOf(userId: string, trace: TracePoint[], extra: Partial<Territory> = {}): Territory {
  const db = world();
  db.users = [person(userId)];
  const r = runCapture(db, userId, { trace, source: "app", steps: 1300 }, { now: NOON, server: true });
  assert.ok(r.ok, `setup capture failed: ${JSON.stringify(r)}`);
  return { ...db.territories[0], ...extra };
}

test("v11 capture on the server: night, limits, taking ground and forts from approved work only", () => {
  // night by the server's clock
  const night = runCapture(world(), "me", { trace: walk(C, 160, NOON - 15 * 60_000), source: "app", steps: 1300 }, { now: Date.parse("2026-12-07T19:00:00Z"), server: true });
  assert.deepEqual(night, { ok: false, error: "night" });

  // bob holds ground; my loop overlaps it and takes part
  const bobs = areaOf("bob", walk(C, 160));
  const db = world();
  db.territories.push(bobs);
  const before = bobs.areaM2;
  const r = runCapture(db, "me", { trace: walk({ lat: C.lat, lng: C.lng + 0.002 }, 160), source: "app", steps: 1300 }, { now: NOON, server: true });
  assert.ok(r.ok);
  if (r.ok) assert.ok(r.takenFrom.length === 1 && r.takenFrom[0].areaM2 > 0);
  assert.ok(db.territories.find((t) => t.userId === "bob")!.areaM2 < before);
  assert.ok(db.notifications.some((n) => n.userId === "bob"));

  // a fort that bob's app invented (no approved work behind it) does not hold on the server
  const fake = areaOf("bob", walk(C, 160), { forts: [{ id: "x", point: C, until: new Date(NOON + 3_600_000).toISOString(), hits: 0 }] });
  const db2 = world();
  db2.territories.push(fake);
  const r2 = runCapture(db2, "me", { trace: walk(C, 120), source: "app", steps: 1300 }, { now: NOON, server: true });
  assert.ok(r2.ok && r2.fortsHeld.length === 0);

  // approved work inside bob's area does: the first loop bounces off, the second takes it
  const real = areaOf("bob", walk(C, 160));
  const db3 = world();
  db3.territories.push(real);
  db3.missions = [{ id: "m1", coordinates: centerOf(decodeShape(real.shape)!)!, status: "done", source: "org", date: "2026-12-01" } as never];
  db3.submissions = [{ id: "s1", userId: "bob", missionId: "m1", verificationStatus: "approved", reviewedAt: new Date(NOON - 3_600_000).toISOString() } as Submission];
  const a = runCapture(db3, "me", { trace: walk(C, 120), source: "app", steps: 1300 }, { now: NOON, server: true });
  assert.ok(a.ok && a.fortsHeld.length === 1, "the fort holds once");
  assert.equal(db3.territories.find((t) => t.userId === "bob")!.fortHits?.m1, 1);
  const b = runCapture(db3, "me", { trace: walk(C, 120, NOON - 9 * 60_000), source: "app", steps: 1300 }, { now: NOON + 60_000, server: true });
  assert.ok(b.ok && b.fortsTaken.length === 1, "the second loop takes it");

  // a web walk adds ground but never takes it
  const db4 = world();
  db4.territories.push(areaOf("bob", walk(C, 160)));
  const w = runCapture(db4, "me", { trace: walk({ lat: C.lat, lng: C.lng + 0.002 }, 160), source: "web" }, { now: NOON, server: true });
  assert.ok(w.ok && w.takenFrom.length === 0 && w.gainedM2 > 0);
  assert.ok(encodeShape(decodeShape(db4.territories[0].shape)!).length > 0);
});

test("v11 capture input: only well-formed numbers reach the server", () => {
  assert.equal(cleanCaptureInput({ trace: "x" }), null);
  assert.equal(cleanCaptureInput({ trace: [{ lat: 91, lng: 0, t: 1 }] }), null);
  assert.equal(cleanCaptureInput({ trace: [{ lat: 1, lng: 2, t: "now" }] }), null);
  assert.equal(cleanCaptureInput({ trace: Array.from({ length: 7000 }, () => ({ lat: 1, lng: 1, t: 1 })) }), null);
  const ok = cleanCaptureInput({ trace: [{ lat: 1, lng: 2, t: 3, acc: "bad" }], source: "app", steps: -5, motion: { windows: 10, still: 20 }, mock: "yes" })!;
  assert.deepEqual(ok, { trace: [{ lat: 1, lng: 2, t: 3, acc: null }], forceClose: false, steps: null, mock: false, source: "app", motion: null });
});
