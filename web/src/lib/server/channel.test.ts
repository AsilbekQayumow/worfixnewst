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
  const m = { id: "m1", title: "Sohilni tozalash", location: "Anhor bo‘yi", date: "2026-12-14T04:30:00Z", capacity: 20, participantsCount: 12, rewardXP: 40, rewardPoints: 15, description: "Birgalikda tozalaymiz" } as Mission;
  const d = await missionDraft(m);
  assert.equal(d.id, "m_m1");
  assert.equal(d.link, "/missions/m1");
  assert.match(d.text, /Sohilni tozalash/);
  assert.match(d.text, /8 ta joy bor/);
  assert.match(d.text, /09:30/);
});
