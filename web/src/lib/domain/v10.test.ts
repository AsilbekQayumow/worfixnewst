import assert from "node:assert/strict";
import test from "node:test";
import { blankFlag, fillFlag, flagClash, FLAG_H, FLAG_LEN, FLAG_PRESETS, FLAG_W, isPixelFlag, pixelFlagOk, pixelFlagSvg, readFlag, stamp } from "../game/pixel-flag";
import { borderLines, circleShape, contains, isNight, loopAround, nearShapes, prevSeason, tierOfRun, traceToShape, type Shape } from "./territory";
import { play, GameError } from "../game/engine";

test("pixel flag: 32 × 20, validation and old flags scaled up", () => {
  assert.equal(FLAG_W * FLAG_H, 640);
  assert.ok(isPixelFlag(blankFlag()));
  assert.equal(pixelFlagOk(blankFlag()), false, "one colour is not a flag");
  const old = "1".repeat(16) + "0".repeat(144);
  const up = readFlag(old)!;
  assert.equal(up.length, FLAG_LEN);
  assert.equal(up.slice(0, FLAG_W * 2), "1".repeat(FLAG_W * 2), "an old pixel becomes 2 × 2");
  assert.equal(readFlag("nope"), null);
  for (const p of FLAG_PRESETS) assert.ok(pixelFlagOk(p.data), `preset ${p.id} is valid`);
});

test("pixel flag: fill, mirrored brush, svg", () => {
  const s = "1".repeat(FLAG_W) + "0".repeat(FLAG_LEN - FLAG_W);
  const f = fillFlag(s, 3, 5, "7");
  assert.equal(f.slice(FLAG_W), "7".repeat(FLAG_LEN - FLAG_W));
  const m = stamp(blankFlag("0"), 0, 0, "5", 2, true);
  assert.equal(m[0], "5"); assert.equal(m[FLAG_W - 1], "5"); assert.equal(m[FLAG_W + 1], "5"); assert.equal(m[FLAG_W + FLAG_W - 2], "5");
  assert.equal((pixelFlagSvg(blankFlag()).match(/<rect/g) ?? []).length, FLAG_H, "one rect per row for a flat colour");
});

test("pixel flag: every flag is its own", () => {
  const mine = stamp(FLAG_PRESETS[0].data, 0, 0, "9", 3);
  assert.ok(flagClash(FLAG_PRESETS[0].data, [])?.id.startsWith("preset:"), "an untouched starting point is refused");
  const other = { id: "u_b", name: "Aziz", data: mine };
  const near = stamp(mine, 10, 10, "1", 1);
  const c = flagClash(near, [other]);
  assert.equal(c?.name, "Aziz");
  assert.ok(c!.need > 0);
  let far = mine;
  for (let y = 0; y < FLAG_H; y += 1) for (let x = 0; x < 5; x++) far = stamp(far, x, y, "e", 1);
  assert.equal(flagClash(far, [other]), null, "different enough");
  assert.equal(flagClash(far, [{ ...other, id: "u_me", data: far }], ["u_me"]), null, "my own earlier flag does not count");
});

test("engine: raising flags — unique, group flags by the leader only", () => {
  const ctx = { now: Date.parse("2026-12-07T10:00:00Z"), user: { id: "a", points: 0, province: "x" }, play: null };
  const mine = stamp(FLAG_PRESETS[1].data, 0, 0, "9", 3);
  let wide = mine; for (let y = 0; y < FLAG_H; y++) for (let x = 20; x < 32; x++) wide = stamp(wide, x, y, "6");
  const r = play({ ...ctx, flags: [] }, { t: "pixelFlag", data: wide });
  assert.equal(r.look?.pixel, wide);
  assert.equal(r.flag?.id, "u_a");
  assert.throws(() => play({ ...ctx, flags: [{ id: "u_b", name: "B", data: wide }] }, { t: "pixelFlag", data: wide }), (e: unknown) => e instanceof GameError && e.code === "flagTaken");
  assert.throws(() => play({ ...ctx, flags: [] }, { t: "pixelFlag", data: FLAG_PRESETS[2].data }), (e: unknown) => e instanceof GameError && e.code === "flagPreset");
  assert.throws(() => play({ ...ctx, group: { id: "g", owner: false } }, { t: "pixelFlag", data: wide, scope: "group" }), (e: unknown) => e instanceof GameError && e.code === "notLeader");
  const g = play({ ...ctx, group: { id: "g", owner: true } }, { t: "pixelFlag", data: wide, scope: "group" });
  assert.equal(g.flag?.id, "g_g");
  assert.equal(g.look, undefined, "a group flag does not change my own look");
});

test("territory v10: neighbours, forts, night, tiers", () => {
  const c = { lat: 39.65, lng: 66.96 };
  const a = (traceToShape(loopAround(c, 120)) as { shape: Shape }).shape;
  const b = (traceToShape(loopAround({ lat: c.lat, lng: c.lng + 0.0029 }, 120)) as { shape: Shape }).shape;
  const far = (traceToShape(loopAround({ lat: c.lat + 0.02, lng: c.lng }, 120)) as { shape: Shape }).shape;
  assert.ok(nearShapes(a, b), "two areas side by side are neighbours");
  assert.ok(borderLines(a, b).length > 0);
  assert.equal(nearShapes(a, far), false);
  assert.ok(contains(circleShape(c, 60), c));
  assert.equal(isNight(Date.parse("2026-12-07T17:30:00Z")), true, "22:30 in Tashkent");
  assert.equal(isNight(Date.parse("2026-12-07T02:00:00Z")), false, "07:00 in Tashkent");
  assert.equal(prevSeason("2026-01"), "2025-12");
  assert.deepEqual([1, 2, 3, 4, 7].map(tierOfRun), [null, "bronze", "silver", "gold", "gold"]);
});
