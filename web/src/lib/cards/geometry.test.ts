import { test } from "node:test";
import assert from "node:assert/strict";
import { angleTo, handlePoint, hit, resize, snapMove } from "./geometry";

const B = { x: 100, y: 100, w: 200, h: 100 };
const near = (a: number, b: number, e = 0.01) => assert.ok(Math.abs(a - b) <= e, `${a} vs ${b}`);

test("hit follows the rotation", () => {
  assert.ok(hit(B, 0, 290, 110));
  assert.ok(!hit(B, 0, 330, 150));
  assert.ok(hit(B, 90, 200, 240), "rotated 90° the box is tall");
  assert.ok(!hit(B, 90, 290, 150));
  assert.ok(hit(B, 0, 310, 150, 12), "padding widens the hit area");
});

test("handles sit on the box and the knob above the top edge", () => {
  const se = handlePoint(B, 0, "se");
  near(se.x, 300); near(se.y, 200);
  const rot = handlePoint(B, 0, "rot", 40);
  near(rot.x, 200); near(rot.y, 60);
  const r90 = handlePoint(B, 90, "rot", 40);
  near(r90.x, 200 + 90, 0.01); near(r90.y, 150, 0.01);
});

test("resizing keeps the opposite corner fixed, also when rotated", () => {
  const r = resize(B, 0, "se", 50, 20, false);
  assert.deepEqual(r.box, { x: 100, y: 100, w: 250, h: 120 });
  const nw = resize(B, 0, "nw", -40, -10, false);
  near(nw.box.x, 60); near(nw.box.y, 90); near(nw.box.x + nw.box.w, 300); near(nw.box.y + nw.box.h, 200);
  const before = handlePoint(B, 30, "nw");
  const rr = resize(B, 30, "se", 40, 10, false).box;
  const after = handlePoint(rr, 30, "nw");
  near(before.x, after.x, 0.5); near(before.y, after.y, 0.5);
});

test("corner drag with ratio keeps the aspect ratio; min size holds; lockH keeps height", () => {
  const r = resize(B, 0, "se", 100, 0, true);
  near(r.box.w / r.box.h, 2); near(r.scale, 1.5);
  assert.equal(resize(B, 0, "e", -500, 0, false).box.w, 24);
  assert.equal(resize(B, 0, "se", 30, 80, false, 24, true).box.h, 100);
});

test("the rotate knob snaps to 15° near multiples", () => {
  assert.equal(angleTo(B, 200, 0), 0);
  assert.equal(angleTo(B, 400, 150), 90);
  assert.equal(angleTo(B, 400, 150 - 3), 90 - 0, "within 4° of 90 snaps");
  assert.notEqual(angleTo(B, 400, 100, false), 90);
});

test("moving snaps to the canvas centre and to other layers, and reports guides", () => {
  const s = snapMove(B, 443, 0, [], 1280, 720, 8);
  assert.equal(s.x + B.w / 2, 640);
  assert.deepEqual(s.guides.x, [640]);
  const t = snapMove(B, 197, 5, [{ x: 500, y: 300, w: 100, h: 100 }], 1280, 720, 8);
  assert.equal(t.x + B.w, 500, "right edge meets the other layer's left edge");
  const free = snapMove(B, 40, 40, [], 1280, 720, 4);
  assert.equal(free.x, 140); assert.deepEqual(free.guides.x, []);
});
