import assert from "node:assert/strict";
import test from "node:test";
import { contains, decodeShape, insideOf, loopAround, overlapM2, type Shape, type TracePoint } from "./territory";
import { runCapture, settleDefense, type CaptureDB } from "../game/capture";
import type { Submission, UserProfile } from "./types";

const NOON = Date.parse("2026-12-07T09:00:00Z");
const C = { lat: 39.6542, lng: 66.9597 };
function walk(center = C, r = 160, start = NOON - 15 * 60_000): TracePoint[] {
  let seed = 11;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  return loopAround(center, r, 60, start, 5.5, 0.08).map((p, i) => ({ lat: p.lat + (rnd() - 0.5) * 0.00004, lng: p.lng + (rnd() - 0.5) * 0.00004, t: p.t + Math.round((rnd() - 0.5) * 3000) + i, acc: 4 + rnd() * 8 }));
}
const person = (id: string) => ({ id, fullName: id.toUpperCase(), role: "volunteer", status: "active", notifyPrefs: {}, look: null }) as unknown as UserProfile;
const world = (): CaptureDB => ({ users: ["me", "bob", "cat"].map(person), territories: [], territoryCaptures: [], walks: [], feed: [], missions: [], groups: [], groupMessages: [], notifications: [], audits: [], submissions: [] });
const cap = (db: CaptureDB, who: string, trace: TracePoint[], now = NOON) => runCapture(db, who, { trace, source: "app", steps: 1300 }, { now, server: true });
const shift = (lng: number) => ({ lat: C.lat, lng: C.lng + lng });

test("v13: anyone may take ground at any time; the loser wins it back with a mission approved within 24 h", () => {
  const db = world();
  assert.ok(cap(db, "bob", walk(C, 160)).ok);
  const bobBefore = db.territories.find((t) => t.userId === "bob")!.areaM2;

  // me takes part of bob's ground, and may chip at him again straight away — no protection
  const a = cap(db, "me", walk(shift(0.002), 160), NOON + 60_000);
  assert.ok(a.ok && a.takenFrom.length === 1);
  const bobAfter = db.territories.find((t) => t.userId === "bob")!;
  assert.ok(bobAfter.areaM2 < bobBefore);
  assert.equal(bobAfter.pending?.length, 1);
  const b = cap(db, "me", walk(shift(0.0005), 140, NOON - 8 * 60_000), NOON + 120_000);
  assert.ok(b.ok && b.takenFrom.length === 1, "no protection: bob loses more");

  // nothing happens without work
  assert.equal(settleDefense(db, "bob", NOON + 3 * 3_600_000), 0);

  // bob submits a mission 3 hours after the first loss; once approved, the ground comes back
  const lostPiece = decodeShape(bobAfter.pending![0].shape)!;
  const meBefore = db.territories.find((t) => t.userId === "me")!;
  const meArea = meBefore.areaM2;
  db.submissions = [{ id: "s", userId: "bob", missionId: "m", verificationStatus: "approved", timestamp: new Date(NOON + 3 * 3_600_000).toISOString(), reviewedAt: new Date(NOON + 5 * 3_600_000).toISOString() } as Submission];
  const won = settleDefense(db, "bob", NOON + 6 * 3_600_000);
  assert.ok(won >= 1);
  const bobNow = decodeShape(db.territories.find((t) => t.userId === "bob")!.shape)!;
  assert.ok(overlapM2(bobNow, lostPiece) >= overlapM2(lostPiece, lostPiece) * 0.97, "the piece is bob's again");
  assert.ok(db.territories.find((t) => t.userId === "me")!.areaM2 < meArea, "and no longer mine");
  assert.ok(db.notifications.some((n) => n.userId === "bob" && n.title === "n.defended"));
  assert.ok(db.notifications.some((n) => n.userId === "me" && n.title === "n.defendedBy"));
});

test("v13: work submitted after the 24 hours does not save the ground", () => {
  const db = world();
  assert.ok(cap(db, "bob", walk(C, 160)).ok);
  assert.ok(cap(db, "me", walk(shift(0.002), 160), NOON + 60_000).ok);
  db.submissions = [{ id: "s", userId: "bob", missionId: "m", verificationStatus: "approved", timestamp: new Date(NOON + 30 * 3_600_000).toISOString(), reviewedAt: new Date(NOON + 31 * 3_600_000).toISOString() } as Submission];
  assert.equal(settleDefense(db, "bob", NOON + 32 * 3_600_000), 0);
});

test("v13: the flag always stands inside the area, even for a crescent", () => {
  const crescent: Shape = [[[[0, 0], [10, 0], [10, 10], [8, 10], [8, 2], [2, 2], [2, 10], [0, 10], [0, 0]]]];
  const p = insideOf(crescent);
  assert.ok(contains(crescent, p), `flag at ${p.lng},${p.lat} is outside`);
  const sq: Shape = [[[[0, 0], [4, 0], [4, 4], [0, 4], [0, 0]]]];
  assert.ok(contains(sq, insideOf(sq)));
  assert.ok(overlapM2(sq, sq) > 0);
});
