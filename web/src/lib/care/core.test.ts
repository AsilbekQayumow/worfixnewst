/** v20: problems, five-minute jobs, trees and the waiting list, over an in-memory store. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { computeGrant } from "../domain/rewards";
import { DICT } from "../i18n/dict";
import { care, careTick, nextTreeCheck, promote, treeStats, type Issue, type Store, type Tree, type Where } from "./core";
import { MICRO } from "./micro";

type Row = Record<string, unknown>;
const DAY = 86_400_000, NOW = Date.parse("2026-12-25T06:00:00Z");
const PH = { full: "data:image/jpeg;base64,AAAA", thumb: "data:image/jpeg;base64,AAAA" };
function world() {
  const t: Record<string, Map<string, Row>> = {};
  const col = (c: string) => (t[c] ??= new Map());
  const hit = (r: Row, [f, op, v]: Where) => (op === "==" ? r[f] === v : op === "in" ? (v as unknown[]).includes(r[f]) : String(r[f] ?? "\uffff") <= String(v));
  const rd = {
    get: async <T,>(c: string, id: string) => structuredClone(col(c).get(id)) as T | undefined,
    list: async <T,>(c: string, w: Where[], max = Infinity) => structuredClone([...col(c).values()].filter((r) => w.every((x) => hit(r, x))).slice(0, max)) as T[],
  };
  const notes: { to: string; key: string; link: string }[] = [];
  const s: Store = {
    ...rd,
    async run(fn) {
      const ops: (() => void)[] = [];
      let wrote = false;
      const guard = { get: <T,>(c: string, id: string) => { assert.equal(wrote, false, "read after a write in a transaction"); return rd.get<T>(c, id); }, list: <T,>(c: string, w: Where[], m?: number) => { assert.equal(wrote, false, "read after a write in a transaction"); return rd.list<T>(c, w, m); } };
      const out = await fn({
        ...guard,
        set: (c, id, d) => { wrote = true; ops.push(() => col(c).set(id, { ...d } as Row)); },
        patch: (c, id, d) => { wrote = true; ops.push(() => { const r = col(c).get(id); if (!r) throw new Error(`patch of a missing document ${c}/${id}`); Object.assign(r, d); }); },
        remove: (c, id) => { wrote = true; ops.push(() => col(c).delete(id)); },
        notify: (to, _t, key, _v, link) => { wrote = true; ops.push(() => notes.push({ to, key, link })); },
      });
      ops.forEach((o) => o());
      return out;
    },
  };
  const user = (id: string, over: Row = {}) => col("users").set(id, { id, fullName: `${id} Test`, role: "volunteer", status: "active", emailVerified: true, onboarded: true, points: 10, province: "S", district: "D", organizationId: null, ...over });
  for (const u of ["a", "b", "c", "d", "e", "f"].map((x) => `user_${x}`)) user(u);
  user("owner", { role: "organization", organizationId: "org_1" }); user("boss", { role: "admin" });
  col("organizations").set("org_1", { id: "org_1", ownerId: "owner", verificationStatus: "approved", totalVolunteers: 2 });
  return { s, col, notes, user };
}
const fails = (p: Promise<unknown>, m: string) => assert.rejects(p, (e: Error) => e.message === m);
const mission = (over: Row = {}): Row => ({ id: "miss_1", organizationId: "org_1", title: "Hashar", status: "published", capacity: 2, participantsCount: 2, deadline: new Date(NOW + DAY).toISOString(), updatedAt: new Date(NOW).toISOString(), ...over });
const report = (w: ReturnType<typeof world>) => care(w.s, "user_a", "issues.add", { title: "Chiqindi uyumi", kind: "trash", lat: 39.6, lng: 66.9, photo: PH }, NOW) as Promise<{ id: string }>;

test("a problem: photo and place are needed, five votes reach the organizations once, a mission solves it", async () => {
  const w = world();
  await fails(care(w.s, "user_a", "issues.add", { title: "Chiqindi uyumi", lat: 39.6, lng: 66.9 }, NOW), "cr.e.photo");
  await fails(care(w.s, "user_a", "issues.add", { title: "Chiqindi uyumi", lat: 39.6, lng: 66.9, photo: { full: "data:text/html;base64,AAAA", thumb: PH.thumb } }, NOW), "cr.e.photo");
  await fails(care(w.s, "owner", "issues.add", { title: "Chiqindi uyumi", lat: 39.6, lng: 66.9, photo: PH }, NOW), "e.volunteersOnly");
  const { id } = await report(w);
  await fails(care(w.s, "user_a", "issues.vote", { id }, NOW), "cr.e.ownVote");
  for (const u of ["user_b", "user_c", "user_c", "user_d"]) await care(w.s, u, "issues.vote", { id }, NOW);
  assert.equal((w.col("issues").get(id) as unknown as Issue).votes.length, 4);
  assert.equal(w.notes.length, 0);
  await care(w.s, "user_e", "issues.vote", { id }, NOW);
  await care(w.s, "user_e", "issues.vote", { id, on: false }, NOW);
  await care(w.s, "user_e", "issues.vote", { id }, NOW);
  assert.deepEqual(w.notes.map((n) => [n.to, n.key]), [["user_a", "n.issueReady"], ["owner", "n.issueForOrg"]]);
  // the list never shows who voted
  const [view] = (await care(w.s, "user_b", "issues.list", {}, NOW)) as Row[];
  assert.equal(view.votes, 5); assert.equal(view.voted, true); assert.equal("userId" in view, false);
  w.col("missions").set("miss_1", mission({ issueId: id }));
  await fails(care(w.s, "user_b", "issues.plan", { missionId: "miss_1" }, NOW), "e.forbidden");
  await care(w.s, "owner", "issues.plan", { missionId: "miss_1" }, NOW);
  assert.equal(w.col("issues").get(id)!.status, "planned");
  Object.assign(w.col("missions").get("miss_1")!, { status: "closed" });
  w.col("submissions").set("miss_1_user_b", { id: "miss_1_user_b", missionId: "miss_1", verificationStatus: "approved" });
  assert.equal((await careTick(w.s, NOW)).fixed, 1);
  assert.equal(w.col("issues").get(id)!.status, "fixed");
});

test("a cancelled mission opens its problem again; three complaints hide one; only the author or an admin deletes it", async () => {
  const w = world();
  const { id } = await report(w);
  w.col("missions").set("miss_1", mission({ issueId: id }));
  await care(w.s, "owner", "issues.plan", { missionId: "miss_1" }, NOW);
  w.col("missions").delete("miss_1");
  await careTick(w.s, NOW);
  assert.equal(w.col("issues").get(id)!.status, "open");
  await care(w.s, "user_b", "issues.flag", { id }, NOW); await care(w.s, "user_b", "issues.flag", { id }, NOW); await care(w.s, "user_c", "issues.flag", { id }, NOW);
  assert.equal(w.col("issues").get(id)!.status, "open");
  await care(w.s, "user_d", "issues.flag", { id }, NOW);
  assert.equal(w.col("issues").get(id)!.status, "hidden");
  assert.equal(((await care(w.s, "user_b", "issues.list", {}, NOW)) as Row[]).length, 0);
  await fails(care(w.s, "user_b", "issues.hidden", {}, NOW), "e.forbidden");
  await fails(care(w.s, "user_b", "issues.remove", { id }, NOW), "e.forbidden");
  await care(w.s, "boss", "issues.remove", { id }, NOW);
  assert.equal(w.col("issues").size + w.col("carePhotos").size, 0);
});

test("five-minute jobs: three a day, one of each kind, a small reward, closed when forgotten", async () => {
  const w = world(), go = (kind: string, now = NOW) => care(w.s, "user_a", "micro.start", { kind, lat: 39.6, lng: 66.9, lang: "ru" }, now) as Promise<{ id: string }>;
  const one = await go("water");
  assert.equal((await go("water")).id, one.id);
  await go("litter"); await go("sort");
  await fails(go("feed"), "cr.e.microLimit");
  const m = w.col("missions").get(one.id)!;
  assert.equal(m.title, "Полейте одно дерево"); assert.equal(m.rewardXP, 15); assert.equal(m.organizationId, "agent_user_a");
  const g = computeGrant({ difficulty: "easy", duration: 5, impactMetrics: [], micro: "water" }, { streak: 0 });
  assert.deepEqual([g.xp, g.points], [15, 3]);
  await go("feed", NOW + DAY);
  w.col("submissions").set(`${one.id}_user_a`, { id: `${one.id}_user_a` });
  assert.equal((await careTick(w.s, NOW + 2 * DAY)).microClosed, 2);
  assert.equal(w.col("missions").get(one.id)!.status, "published");
  assert.equal(MICRO.every((x) => x.steps.every((s) => s.split("|").length === x.steps[0].split("|").length)), true);
});

test("trees: the next check, its reminder, the distance rule and the coins", async () => {
  const planted = "2026-11-20T00:00:00.000Z";
  assert.equal(nextTreeCheck(planted, [], NOW).month, 1);
  assert.equal(nextTreeCheck("2026-06-01T00:00:00.000Z", [], NOW).month, 3); // the missed first check is not asked for any more
  assert.equal(nextTreeCheck(planted, [{ month: 1, state: "gone" }], NOW).month, null);
  assert.equal(nextTreeCheck(planted, [{ month: 1, state: "alive" }], NOW).dueAt, "2027-02-20T00:00:00.000Z");
  const w = world();
  const add = (plantedAt: string, now: number, lat = 39.6) => care(w.s, "user_a", "trees.add", { kind: "fruit", plantedAt, lat, lng: 66.9, photo: PH }, now) as Promise<{ id: string }>;
  const { id } = await add("2026-11-20", Date.parse("2026-11-21T00:00:00Z"));
  await fails(add("2026-11-20", NOW), "cr.e.treeSame");
  await fails(add("2020-01-01", NOW, 39.7), "cr.e.plantedAt");
  assert.equal((await careTick(w.s, NOW)).trees, 1);
  assert.equal((await careTick(w.s, NOW)).trees, 0);
  const check = (who: string, tree: string, lat: number, now = NOW) => care(w.s, who, "trees.check", { id: tree, state: "alive", lat, lng: 66.9, accuracy: 10, photo: PH }, now) as Promise<{ coins: number }>;
  await fails(check("user_b", id, 39.61), "cr.e.treeFar");
  assert.equal((await check("user_b", id, 39.6)).coins, 5);
  assert.equal(w.col("users").get("user_b")!.points, 15);
  assert.equal(w.notes.at(-1)!.key, "n.tree.alive");
  await fails(check("user_c", id, 39.6), "cr.e.notDue");
  // an old date typed today can be checked but pays nothing
  const old = await add("2026-10-01", NOW, 39.65);
  assert.equal((await check("user_c", old.id, 39.65)).coins, 0);
  await add("2026-12-20", NOW, 39.66);
  assert.deepEqual(treeStats([...w.col("trees").values()] as unknown as Tree[]), { planted: 3, checked: 2, living: 2, share: 100 });
});

test("the waiting list: places go in order, skip people who cannot come, never above capacity", async () => {
  const w = world();
  w.col("missions").set("miss_1", mission());
  const join = (u: string, at: number) => care(w.s, u, "wait.join", { missionId: "miss_1" }, at);
  await join("user_a", NOW); await join("user_b", NOW + 1); await join("user_c", NOW + 2); await join("user_a", NOW + 3);
  assert.deepEqual(await care(w.s, "user_c", "wait.state", { missionId: "miss_1" }, NOW), { count: 3, position: 3 });
  assert.equal(w.notes.length, 0);
  Object.assign(w.col("missions").get("miss_1")!, { participantsCount: 1 }); // somebody left
  await care(w.s, "user_f", "wait.sweep", { missionId: "miss_1" }, NOW);
  assert.equal(w.col("participants").get("miss_1_user_a")!.status, "accepted");
  assert.equal(w.col("missions").get("miss_1")!.participantsCount, 2);
  assert.deepEqual(w.notes.map((n) => [n.to, n.key]), [["user_a", "n.waitIn"], ["owner", "n.newVolunteer"]]);
  await promote(w.s, "miss_1", NOW);
  assert.equal(w.col("participants").size, 1);
  w.user("user_b", { status: "suspended" });
  Object.assign(w.col("missions").get("miss_1")!, { capacity: 5 }); // the organization added places
  assert.ok((await careTick(w.s, NOW)).promoted >= 1);
  assert.equal(w.col("participants").has("miss_1_user_b"), false);
  assert.equal(w.col("participants").get("miss_1_user_c")!.status, "accepted");
  assert.equal(w.col("missions").get("miss_1")!.participantsCount, 3);
  await fails(join("user_a", NOW), "e.alreadyJoined");
  await fails(care(w.s, "user_d", "wait.join", { missionId: "miss_1" }, NOW + 2 * DAY), "e.missionClosed");
});

test("deleting an account takes its reports along; unknown operations and people are refused; every text has three languages", async () => {
  const w = world();
  await report(w);
  await care(w.s, "user_a", "me.erase", {}, NOW);
  assert.equal(w.col("issues").size + w.col("carePhotos").size, 0);
  await fails(care(w.s, "user_a", "constructor", {}, NOW), "e.notFound");
  await fails(care(w.s, "nobody", "issues.list", {}, NOW), "e.signIn");
  for (const k of ["waitIn", "issueReady", "issueForOrg", "issuePlanned", "issueFixed", "issueHidden", "treeDue", "tree.alive", "tree.weak", "tree.gone"]) for (const l of ["uz", "ru", "en"] as const) for (const p of ["t", "b"]) assert.ok(DICT[l][`n.${k}.${p}`], `${l} n.${k}.${p}`);
});
