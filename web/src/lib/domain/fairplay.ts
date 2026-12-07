/**
 * v6 · Feature 10: GPS fair play for territory walks and mission check-ins.
 * Only the resulting numbers are stored, never the raw trace.
 *
 * Signals: the phone's mock-location flag, steps per km (the strongest: ~1000–1500 on foot, ~0 in a car),
 * the 95th-percentile speed, a suspiciously constant accuracy (typical of fake GPS), and stretches dropped as too fast.
 * The score is 0…1. v11 adds teleport jumps, generated (too regular) routes, edited or replayed timestamps and a phone
 * that lay still while the dot walked; the check runs on the server (functions/territory-capture), so the app cannot skip it.
 * In shadow mode the verdict is only recorded; a mock location always blocks the walk.
 */
import { distanceM, type TracePoint } from "./territory";

export type MoveMode = "walk" | "assisted";

export interface TrackStats {
  distanceM: number;
  durationS: number;
  p95Speed: number;
  /** null when the device gave no step count (web, or the permission was denied) */
  stepsPerKm: number | null;
  /** 0…1: how straight the path runs, segment by segment (roads driven at speed are very straight) */
  straightness: number;
  accuracyMedian: number | null;
  /** every fix reported the very same accuracy */
  accuracyFlat: boolean;
  source: "app" | "web";
  mock: boolean;
  /** v11: teleports — a jump far too long for the time between two fixes */
  jumps: number;
  /** v11: every step the same length at the same interval (a generated route, not a person) */
  synthetic: boolean;
  /** v11: timestamps that go backwards, lie in the future or are far too old (a replayed or edited trace) */
  clockBad: boolean;
  /** v11: the phone's motion sensor during the walk — share of seconds it lay still (null: no sensor data) */
  stillShare: number | null;
}

/** v11: what the phone's accelerometer saw during the walk, in one-second windows. */
export interface MotionSample { windows: number; still: number }

export const FAIRPLAY = {
  /** shadow = score and record only. v11: off — a walk nobody walked gives no area (the check runs on the server) */
  shadow: false,
  p95Kmh: 14,
  minStepsPerKm: 600,
  /** the step check needs this much distance to mean anything */
  stepsMinDistanceM: 200,
  accept: 0.3,
  reject: 0.6,
  /** v11: a single jump this long at this speed is a teleport, not GPS noise */
  jumpM: 400,
  jumpKmh: 80,
  /** v11: a trace whose last fix is older than this is a replay (offline walks are sent within two days) */
  maxAgeMs: 48 * 3_600_000,
  maxDurationMs: 6 * 3_600_000,
  /** v11: the phone lay still for more than this share of a walk of at least `stepsMinDistanceM` */
  stillShare: 0.9,
  stillMinWindows: 30,
  /** three rejections in 30 days → a moderator looks at the account */
  strikes: 3,
  strikeDays: 30,
} as const;

function percentile(values: number[], p: number) {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil(p * s.length) - 1))];
}

const cv = (xs: number[]) => {
  if (xs.length < 2) return 1;
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  if (m <= 0) return 1;
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length) / m;
};

export function trackStats(points: TracePoint[], extra: { steps?: number | null; mock?: boolean; source: "app" | "web"; motion?: MotionSample | null; now?: number }): TrackStats {
  const speeds: number[] = [];
  let dist = 0;
  let turn = 0;
  let turns = 0;
  let prevHeading: number | null = null;
  let jumps = 0, backwards = false;
  const segD: number[] = [], segT: number[] = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const d = distanceM(a, b);
    const dt = (b.t - a.t) / 1000;
    dist += d;
    if (dt < 0) backwards = true;
    if (dt > 0) speeds.push((d / dt) * 3.6);
    if (d >= FAIRPLAY.jumpM && (dt <= 0 || (d / dt) * 3.6 > FAIRPLAY.jumpKmh)) jumps++;
    if (d >= 3 && dt > 0) { segD.push(d); segT.push(dt); }
    if (d < 3) continue;
    const h = Math.atan2(b.lng - a.lng, b.lat - a.lat);
    if (prevHeading != null) {
      let dh = Math.abs(h - prevHeading);
      if (dh > Math.PI) dh = 2 * Math.PI - dh;
      turn += dh;
      turns++;
    }
    prevHeading = h;
  }
  const accs = points.map((p) => p.acc).filter((x): x is number => typeof x === "number");
  const steps = typeof extra.steps === "number" && extra.steps >= 0 ? extra.steps : null;
  const first = points[0]?.t ?? 0, last = points[points.length - 1]?.t ?? 0;
  const now = extra.now;
  const clockBad = backwards || last - first > FAIRPLAY.maxDurationMs
    || (now != null && points.length > 0 && (last > now + 2 * 60_000 || now - last > FAIRPLAY.maxAgeMs));
  const m = extra.motion;
  const stillShare = m && m.windows >= FAIRPLAY.stillMinWindows ? Math.round((m.still / m.windows) * 100) / 100 : null;
  return {
    distanceM: Math.round(dist),
    durationS: points.length > 1 ? Math.round((points[points.length - 1].t - points[0].t) / 1000) : 0,
    p95Speed: Math.round(percentile(speeds, 0.95) * 10) / 10,
    stepsPerKm: steps == null || dist < 1 ? null : Math.round(steps / (dist / 1000)),
    straightness: turns ? Math.round((1 - turn / turns / Math.PI) * 100) / 100 : 1,
    accuracyMedian: accs.length ? percentile(accs, 0.5) : null,
    // v11: also a fake-GPS app that reports a perfect fix (0–1 m) every time
    accuracyFlat: accs.length >= 8 && (new Set(accs.map((a) => Math.round(a * 10))).size === 1 || percentile(accs, 0.9) <= 1),
    source: extra.source,
    mock: Boolean(extra.mock),
    jumps,
    synthetic: segD.length >= 20 && cv(segD) < 0.04 && cv(segT) < 0.02,
    clockBad,
    stillShare,
  };
}

export type FairplayFlag = "mock" | "fast" | "no_steps" | "flat_accuracy" | "dropped" | "jump" | "synthetic" | "clock" | "still";

export function fairplayScore(s: TrackStats, opts: { mode?: MoveMode; droppedFast?: number; points?: number } = {}) {
  const flags: FairplayFlag[] = [];
  let score = 0;
  if (s.mock) { flags.push("mock"); score += 1; }
  if (s.p95Speed > FAIRPLAY.p95Kmh) { flags.push("fast"); score += 0.4; }
  if ((opts.mode ?? "walk") === "walk" && s.stepsPerKm != null && s.distanceM >= FAIRPLAY.stepsMinDistanceM && s.stepsPerKm < FAIRPLAY.minStepsPerKm) {
    flags.push("no_steps");
    score += 0.45;
  }
  if (s.accuracyFlat) { flags.push("flat_accuracy"); score += 0.25; }
  if (opts.points && opts.droppedFast && opts.droppedFast / opts.points > 0.2) { flags.push("dropped"); score += 0.2; }
  // v11: signs that nobody walked this trace
  if (s.jumps > 0) { flags.push("jump"); score += Math.min(0.6, 0.35 * s.jumps); }
  if (s.synthetic) { flags.push("synthetic"); score += 0.45; }
  if (s.clockBad) { flags.push("clock"); score += 0.6; }
  if ((opts.mode ?? "walk") === "walk" && s.stillShare != null && s.distanceM >= FAIRPLAY.stepsMinDistanceM && s.stillShare > FAIRPLAY.stillShare) {
    flags.push("still");
    score += 0.45;
  }
  return { score: Math.min(1, Math.round(score * 100) / 100), flags };
}

export type FairplayVerdict = "accept" | "delay" | "reject";
export const fairplayVerdict = (score: number): FairplayVerdict => (score < FAIRPLAY.accept ? "accept" : score < FAIRPLAY.reject ? "delay" : "reject");

/**
 * What actually happens to the walk. A mock location always blocks it; otherwise the verdict is applied only
 * when shadow mode is off. A web walk (no mock or step signal) may add area but never takes it from others.
 */
export function fairplayOutcome(s: TrackStats, score: number, shadow: boolean = FAIRPLAY.shadow) {
  const verdict = fairplayVerdict(score);
  const blocked = s.mock || (!shadow && verdict === "reject");
  const mayTake = !blocked && s.source === "app" && score < FAIRPLAY.accept;
  return { verdict, blocked, mayTake, delayed: !blocked && !shadow && verdict === "delay" };
}
