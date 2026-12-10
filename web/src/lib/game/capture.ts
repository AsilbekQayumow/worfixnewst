/**
 * v11: turning a finished walk into area — one function for the demo (in the browser) and for Firebase mode,
 * where it runs on the server (functions/territory-capture) so the app cannot skip a rule: the night ban,
 * the daily limit, fair play (fake GPS), forts, revenge, flag falls, walking together and the no-mercy rule.
 *
 * It works on plain arrays (the same shape as the demo database) and changes them in place; the caller
 * saves what changed. Nothing here reads the clock except through `env.now`.
 */
import {
  bboxOf, centerOf, circleShape, cleanTrace, contains, decodeShape, encodeShape, isNight, uzHour, nearShapes, overlapM2, overlapShape, prevSeason, seasonOf,
  shapeArea, subtractShape, TERRITORY, traceToShape, unionShapes, type CaptureError, type Shape, type TracePoint,
} from "../domain/territory";
import { fairplayOutcome, fairplayScore, FAIRPLAY, trackStats, type MotionSample } from "../domain/fairplay";
import { DomainError } from "../domain/permissions";
import type { AuditLog, FeedEvent, Fort, Group, GroupMessage, LiveWalk, Mission, Notification, Submission, Territory, TerritoryCapture, UserProfile } from "../domain/types";

export interface CaptureDB {
  users: UserProfile[];
  territories: Territory[];
  territoryCaptures: TerritoryCapture[];
  walks: LiveWalk[];
  feed: FeedEvent[];
  missions: Mission[];
  groups: Group[];
  groupMessages: GroupMessage[];
  notifications: Notification[];
  audits: AuditLog[];
  /** approved work of the owners of the areas this walk touches (forts) */
  submissions: Submission[];
}

export interface CaptureInput {
  trace: TracePoint[];
  forceClose?: boolean;
  steps?: number | null;
  mock?: boolean;
  source?: "app" | "web";
  /** v11: the phone's accelerometer during the walk */
  motion?: MotionSample | null;
}

export interface CaptureEnv {
  now: number;
  /** on the server forts come from approved work only (never from what an app wrote) */
  server: boolean;
  /** the caller's device line for the audit log */
  device?: string | null;
}

export type CaptureOk = {
  ok: true; gainedM2: number; areaM2: number; takenFrom: { name: string; areaM2: number }[]; missionsInside: number; shape: Shape; fairplay: "accept" | "delay" | "reject";
  revenge: boolean; flagsDown: string[]; fortsHeld: string[]; fortsTaken: string[]; neighbors: { name: string; pct: number }[]; duo: string | null;
};
export type CaptureFail = { ok: false; error: CaptureError | "limit" | "fairplay" | "mock" | "night"; toStartM?: number; reasons?: string[] };
export type CaptureResult = CaptureOk | CaptureFail;

type GamePref = "areaTaken" | "flagDown" | "neighbor" | "revenge" | "duo" | "flagLike";
const DAY = 86_400_000;
/** v13: the loser's window: work submitted within 24 h of the loss saves the ground; the notice stays 72 h so a late approval still counts. */
export const DEFENSE_HOURS = 24;
export const FORT_HOURS = 48;
const id = () => globalThis.crypto.randomUUID();
const iso = (t: number) => new Date(t).toISOString();

export function fmtArea(m2: number) {
  return m2 >= 100_000 ? `${(m2 / 1_000_000).toFixed(2)} km²` : `${Math.round(m2).toLocaleString("en-US").replace(/,/g, " ")} m²`;
}
const boxesMeet = (a: number[], b: number[]) => a.length === 4 && b.length === 4 && a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];
function setShape(t: Territory, s: Shape | null, at: string) {
  t.shape = s ? encodeShape(s) : "";
  t.areaM2 = shapeArea(s);
  t.center = s ? centerOf(s) : null;
  t.bbox = s ? bboxOf(s) : [];
  t.updatedAt = at;
}

/**
 * The forts of an area: approved work of the owner inside it in the last 48 hours. Hits are kept in
 * `fortHits` (written only here), so an app cannot put a fallen fort back up.
 */
export function fortsOf(t: Territory, missions: Mission[], submissions: Submission[], now: number): Fort[] {
  const s = decodeShape(t.shape);
  if (!s) return [];
  const hits = t.fortHits ?? {};
  const out: Fort[] = [];
  for (const x of submissions) {
    if (x.userId !== t.userId || x.verificationStatus !== "approved" || !x.reviewedAt) continue;
    const until = Date.parse(x.reviewedAt) + FORT_HOURS * 3_600_000;
    if (until <= now) continue;
    const m = missions.find((y) => y.id === x.missionId);
    if (!m?.coordinates || !contains(s, m.coordinates) || out.some((f) => f.id === m.id)) continue;
    const h = hits[m.id] ?? 0;
    if (h >= 2) continue;
    out.push({ id: m.id, point: m.coordinates, until: iso(until), hits: h });
  }
  return out;
}

/**
 * v13: defending. Ground taken from someone comes back to them when they submit a mission within 24 hours of the loss
 * and it gets approved (also later, within 72 h). Everyone may still take anyone's ground, whenever they like.
 * Works on plain arrays like runCapture; returns how many pieces were won back.
 */
export function settleDefense(db: Pick<CaptureDB, "territories" | "notifications" | "submissions" | "users">, userId: string, now: number): number {
  const at = iso(now);
  const mine = db.territories.find((t) => t.userId === userId && t.pending?.length && t.season === seasonOf(now));
  if (!mine?.pending) return 0;
  const subs = db.submissions.filter((x) => x.userId === userId && x.verificationStatus === "approved");
  let won = 0;
  const keep: NonNullable<Territory["pending"]> = [];
  for (const p of mine.pending) {
    const lostAt = Date.parse(p.at);
    if (now - lostAt >= 3 * DAY) continue; // expired pieces are dropped
    const until = lostAt + DEFENSE_HOURS * 3_600_000;
    // v13: the mission must be done AND approved inside the 24 hours, otherwise the ground stays with the taker for good
    const saved = subs.some((x) => { const ts = Date.parse(x.timestamp), ok = Date.parse(x.reviewedAt ?? x.timestamp); return ts >= lostAt && ts <= until && ok <= until; });
    if (!saved) { if (now <= until) keep.push(p); continue; }
    const piece = decodeShape(p.shape);
    if (!piece) continue;
    setShape(mine, unionShapes(decodeShape(mine.shape), piece), at);
    mine.lostM2 = Math.max(0, mine.lostM2 - p.m2);
    const taker = db.territories.find((t) => t.userId === p.by && t.season === mine.season);
    if (taker) {
      const tk = decodeShape(taker.shape);
      const left = tk ? subtractShape(tk, piece) : null;
      setShape(taker, left, at);
    }
    won++;
    const note = (to: string, key: string, values: Record<string, unknown>) => {
      if (db.users.find((x) => x.id === to)?.notifyPrefs?.areaTaken === false) return;
      db.notifications.unshift({ id: id(), userId: to, type: "system", title: key, message: JSON.stringify(values), link: "/app/map", read: false, createdAt: at });
    };
    note(userId, "n.defended", { area: fmtArea(p.m2) });
    note(p.by, "n.defendedBy", { name: db.users.find((x) => x.id === userId)?.fullName ?? "—", area: fmtArea(p.m2) });
  }
  mine.pending = keep;
  return won;
}

export function runCapture(db: CaptureDB, userId: string, input: CaptureInput, env: CaptureEnv): CaptureResult {
  const { trace } = input;
  const now = env.now, at = iso(now);
  const u = db.users.find((x) => x.id === userId);
  if (!u || u.status !== "active") throw new DomainError("forbidden", "e.signIn");
  if (u.role !== "volunteer") throw new DomainError("forbidden", "e.volunteersOnly");
  // v10: no captures at night — the walk's start decides, so a loop started at 21:50 still counts
  if (trace.length && isNight(trace[0].t)) return { ok: false, error: "night" };
  // the server's clock too: a walk started before 22:00 may still be sent until 23:00
  if (env.server) { const h = uzHour(now); if (h >= 23 || h < 6) return { ok: false, error: "night" }; }
  const res = traceToShape(trace, { forceClose: input.forceClose });
  if ("error" in res) return { ok: false, error: res.error, toStartM: res.toStartM };
  const stats = cleanTrace(trace);
  const groupOf = (uid: string) => db.groups.find((g) => g.members.includes(uid)) ?? null;
  const g = groupOf(u.id);
  const season = seasonOf(now);

  // v6/v11: fair play — numbers only, the trace itself is not stored
  const fp = trackStats(trace, { steps: input.steps, mock: input.mock, source: input.source ?? "web", motion: input.motion ?? null, now: env.server ? now : undefined });
  const fpScore = fairplayScore(fp, { mode: u.moveMode ?? "walk", droppedFast: stats.droppedFast, points: trace.length });
  const fpOut = fairplayOutcome(fp, fpScore.score);
  const fairplay = {
    score: fpScore.score, flags: fpScore.flags, verdict: fpOut.verdict, p95Speed: fp.p95Speed, stepsPerKm: fp.stepsPerKm, accuracyMedian: fp.accuracyMedian,
    source: fp.source, mock: fp.mock, shadow: FAIRPLAY.shadow, countsAfter: fpOut.delayed ? iso(now + DAY) : null,
    jumps: fp.jumps, stillShare: fp.stillShare,
  };
  const log = (action: string, resourceId: string, detail: string) =>
    db.audits.unshift({ id: id(), actor: u.id, actorRole: u.role, action, resource: "territories", resourceId, timestamp: at, detail, ipAddress: null, device: env.device ?? null });
  if (fpOut.blocked) {
    db.territoryCaptures.push({
      id: id(), userId: u.id, groupId: g?.id ?? null, season, areaM2: 0, gainedM2: 0, distanceM: stats.distanceM, durationS: stats.durationS,
      maxSpeedKmh: stats.maxSpeedKmh, droppedFast: stats.droppedFast, takenFrom: [], createdAt: at, fairplay,
    });
    log("territory.fairplay_block", u.id, fpScore.flags.join(","));
    // v12: the signs that stopped it go back to the player, so they know what happened
    return { ok: false, error: fp.mock ? "mock" : "fairplay", reasons: fpScore.flags };
  }
  if (db.territoryCaptures.filter((c) => c.userId === u.id && Date.parse(c.createdAt) > now - DAY && c.areaM2 > 0).length >= TERRITORY.capturesPerDay) {
    return { ok: false, error: "limit" };
  }

  const notify = (to: string, pref: GamePref, key: string, values: Record<string, unknown>, link: string | null) => {
    const p = db.users.find((x) => x.id === to);
    if (p?.notifyPrefs?.[pref] === false) return;
    db.notifications.unshift({ id: id(), userId: to, type: "system", title: key, message: JSON.stringify(values), link, read: false, createdAt: at });
  };
  const flagOf = (uid: string) => db.users.find((x) => x.id === uid)?.look?.pixel ?? groupOf(uid)?.flag ?? null;
  const nameOf = (uid: string) => db.users.find((y) => y.id === uid)?.fullName ?? "—";
  const live = () => db.territories.filter((t) => t.season === season && t.areaM2 > 0 && t.shape);

  const box = bboxOf(res.shape);
  const takenFrom: { userId: string; areaM2: number }[] = [];
  // v10: walking together — a friend out on a walk who chose me as I chose them; neither takes from the other
  const myWalk = db.walks.find((w) => w.id === u.id);
  const partner = myWalk?.partner ? db.walks.find((w) => w.id === myWalk.partner && w.partner === u.id && now - Date.parse(w.updatedAt) < 30 * 60_000) ?? null : null;
  const duo = partner?.userId ?? null;
  const flagsDown: string[] = [], fortsHeld: string[] = [], fortsTaken: string[] = [];

  for (const t of live()) {
    if (!fpOut.mayTake) break;
    // v10: no mercy — group mates' area can be taken too; only your own (and a walking partner's) is skipped
    if (t.userId === u.id || t.userId === duo || !boxesMeet(t.bbox, box)) continue;
    const s = decodeShape(t.shape);
    if (!s || overlapM2(s, res.shape) < 50) continue;
    // v10: forts — approved work holds out against the first loop over it for 48 hours; the second one takes it
    let take: Shape | null = res.shape;
    const forts = env.server ? fortsOf(t, db.missions, db.submissions, now) : (t.forts ?? []).filter((f) => Date.parse(f.until) > now && f.hits < 2);
    const hitForts = forts.filter((f) => contains(res.shape, f.point) || contains(circleShape(f.point), centerOf(res.shape)));
    if (hitForts.length) {
      const hits = { ...(t.fortHits ?? {}) };
      for (const f of hitForts) {
        if (f.hits >= 1) { fortsTaken.push(t.userId); hits[f.id] = 2; f.hits = 2; continue; }
        f.hits = 1;
        hits[f.id] = 1;
        fortsHeld.push(t.userId);
        if (take) take = subtractShape(take, circleShape(f.point));
      }
      t.fortHits = hits;
      t.forts = forts.filter((f) => f.hits < 2);
      t.updatedAt = at;
      if (fortsHeld.includes(t.userId)) notify(t.userId, "areaTaken", "n.fortHeld", { name: u.fullName }, "/app/map");
    }
    if (!take || overlapM2(s, take) < 50) continue;
    const centreBefore = t.center;
    const lostPart = overlapShape(s, take);
    // v13: anyone may take ground; the loser has 24 hours to win it back with approved work (see settleDefense)
    const left = subtractShape(s, take);
    const area = shapeArea(left);
    const lost = t.areaM2 - area;
    if (lost <= 0) continue;
    setShape(t, left, at);
    t.lostM2 += lost;
    if (lostPart) t.pending = [...(t.pending ?? []).filter((x) => now - Date.parse(x.at) < 3 * DAY), { by: u.id, byName: u.fullName, at, shape: encodeShape(lostPart), m2: lost }].slice(-8);
    takenFrom.push({ userId: t.userId, areaM2: lost });
    // v10: where it was taken (a revenge within a day takes it back for double XP)
    if (lostPart) t.losses = [...(t.losses ?? []).filter((l) => now - Date.parse(l.at) < DAY), { by: u.id, byName: u.fullName, at, point: centerOf(lostPart)!, m2: lost }].slice(-8);
    // v10: walking over the centre of someone's area knocks their flag down; mine flies there instead
    if (centreBefore && contains(take, centreBefore)) {
      t.fallen = { by: u.id, byName: u.fullName, at, point: centreBefore };
      flagsDown.push(nameOf(t.userId));
      notify(t.userId, "flagDown", "n.flagDown", { name: u.fullName }, `/app/map?retake=${centreBefore.lat.toFixed(5)},${centreBefore.lng.toFixed(5)}&by=${encodeURIComponent(u.fullName)}`);
      db.feed.push({ id: id(), kind: "flagDown", by: u.id, userId: t.userId, name: u.fullName, areaM2: lost, point: centreBefore, flag: flagOf(u.id), color: u.mapColor ?? null, at });
    }
    const recent = t.takenNotice && t.takenNotice.by === u.id && now - Date.parse(t.takenNotice.at) < 12 * 3_600_000;
    if (lost >= TERRITORY.notifyLossM2 && !recent) {
      t.takenNotice = { by: u.id, at };
      const c = centerOf(res.shape);
      // v7: the notice opens the map on the lost spot with a "take it back" banner
      notify(t.userId, "areaTaken", "n.territoryTaken", { name: u.fullName, area: fmtArea(lost), left: fmtArea(area) }, c ? `/app/map?retake=${c.lat.toFixed(5)},${c.lng.toFixed(5)}&by=${encodeURIComponent(u.fullName)}` : "/app/map");
    }
  }

  const tid = `${season}_${u.id}`;
  let mine = db.territories.find((t) => t.id === tid);

  const before = mine?.areaM2 ?? 0;
  const merged = unionShapes(decodeShape(mine?.shape), res.shape)!;
  if (!mine) {
    mine = { id: tid, userId: u.id, groupId: g?.id ?? null, season, shape: "", areaM2: 0, center: null, bbox: [], captures: 0, lostM2: 0, createdAt: at, updatedAt: at, decayCheckedAt: at, takenNotice: null };
    db.territories.push(mine);
    // v10: seasons in a row with an area set the border tier (bronze 2, silver 3, gold 4+)
    const run = u.seasonRun;
    if (run?.last !== season) { u.seasonRun = { last: season, n: run?.last === prevSeason(season) ? run.n + 1 : 1 }; u.updatedAt = at; }
  }
  // v10: revenge — taking back, within a day, a spot someone took from me
  const back = (mine.losses ?? []).filter((l) => now - Date.parse(l.at) < DAY && contains(res.shape, l.point));
  const revenge = back.length > 0;
  if (revenge) {
    mine.losses = (mine.losses ?? []).filter((l) => !back.includes(l) && now - Date.parse(l.at) < DAY);
    for (const by of new Set(back.map((l) => l.by))) notify(by, "revenge", "n.revenge", { name: u.fullName }, "/app/map");
  }
  if (mine.fallen && contains(res.shape, mine.fallen.point)) mine.fallen = null;
  setShape(mine, merged, at);
  mine.captures += 1;
  mine.groupId = g?.id ?? null;
  if (env.server) mine.forts = fortsOf(mine, db.missions, db.submissions, now);
  const gained = Math.max(0, mine.areaM2 - before);
  db.territoryCaptures.push({
    id: id(), userId: u.id, groupId: g?.id ?? null, season, areaM2: res.areaM2, gainedM2: gained, distanceM: stats.distanceM, durationS: stats.durationS,
    maxSpeedKmh: stats.maxSpeedKmh, droppedFast: stats.droppedFast, takenFrom, createdAt: at, loop: encodeShape(res.shape), fairplay, revenge, duo,
  });
  // v10: neighbours — areas whose edge now runs within ~40 m of mine
  const mineShape = decodeShape(mine.shape);
  const neighbors: { name: string; pct: number; userId: string }[] = [];
  if (mineShape) for (const t of live()) {
    if (t.userId === u.id) continue;
    const ts = decodeShape(t.shape);
    if (!ts || !nearShapes(mineShape, ts)) continue;
    neighbors.push({ userId: t.userId, name: nameOf(t.userId), pct: Math.round((mine.areaM2 / Math.max(1, t.areaM2) - 1) * 100) });
  }
  for (const n of neighbors.slice(0, 4)) notify(n.userId, "neighbor", n.pct >= 0 ? "n.neighborBigger" : "n.neighborSmaller", { name: u.fullName, pct: Math.abs(n.pct) }, "/app/map");
  // v10: the live map ticker
  db.feed.push({ id: id(), kind: revenge ? "revenge" : duo ? "duo" : "capture", by: u.id, userId: u.id, name: u.fullName, areaM2: gained, point: centerOf(res.shape), flag: flagOf(u.id), color: u.mapColor ?? null, at });
  if (duo) notify(duo, "duo", "n.duoDone", { name: u.fullName, area: fmtArea(gained) }, "/app/map");
  const inside = db.missions.filter((m) => m.status === "published" && m.source !== "agent" && Date.parse(m.date) > now && m.coordinates && contains(res.shape, m.coordinates)).length;
  if (g) db.groupMessages.push({ id: id(), groupId: g.id, from: u.id, text: JSON.stringify({ key: "gm.territory", values: { name: u.fullName, area: fmtArea(gained) } }), kind: "system", signalId: null, readBy: [u.id], createdAt: at, reactions: {}, replyTo: null, editedAt: null, deletedAt: null });
  log("territory.capture", tid, String(gained));
  return {
    ok: true, gainedM2: gained, areaM2: mine.areaM2, missionsInside: inside, revenge, flagsDown, duo: duo ? nameOf(duo) : null, shape: res.shape, fairplay: fpOut.verdict,
    fortsHeld: [...new Set(fortsHeld)].map(nameOf), fortsTaken: [...new Set(fortsTaken)].map(nameOf), neighbors: neighbors.map(({ name, pct }) => ({ name, pct })),
    takenFrom: takenFrom.map((x) => ({ name: nameOf(x.userId), areaM2: x.areaM2 })),
  };
}
