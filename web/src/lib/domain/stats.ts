/**
 * v14 · proposal 6: open statistics for partners (a committee, a sponsor, a school): what volunteers did, by region.
 * Only totals leave this function: no names, no photos, no places finer than a region.
 */
import type { Mission, Submission, UserProfile } from "./types";

export interface RegionStats { province: string; missions: number; hours: number; people: number }
export interface PublicStats {
  at: string;
  total: { missions: number; hours: number; people: number; organizations: number; impact: { label: string; amount: number }[] };
  month: { missions: number; hours: number; people: number };
  regions: RegionStats[];
}

type Sub = Pick<Submission, "userId" | "missionId" | "verificationStatus" | "timestamp"> & { reviewedAt?: string | null; grant?: Submission["grant"] };
type Mis = Pick<Mission, "id" | "duration" | "impactMetrics" | "organizationId">;
type Usr = Pick<UserProfile, "id" | "province">;

const round1 = (n: number) => Math.round(n * 10) / 10;

export function aggregateStats(subs: Sub[], missions: Mis[], users: Usr[], now = Date.now()): PublicStats {
  const mById = new Map(missions.map((m) => [m.id, m]));
  const province = new Map(users.map((u) => [u.id, u.province || ""]));
  const since = new Date(now - 30 * 86_400_000).toISOString();
  const impact: Record<string, number> = {};
  const regions = new Map<string, { missions: number; hours: number; people: Set<string> }>();
  const people = new Set<string>(), orgs = new Set<string>(), monthPeople = new Set<string>();
  let missionsDone = 0, hours = 0, mMissions = 0, mHours = 0;
  for (const s of subs) {
    if (s.verificationStatus !== "approved") continue;
    const m = mById.get(s.missionId);
    const h = s.grant?.hours ?? (m ? m.duration / 60 : 0);
    missionsDone++; hours += h; people.add(s.userId);
    if (m && !m.organizationId.startsWith("agent")) orgs.add(m.organizationId);
    const got = s.grant?.impact && Object.keys(s.grant.impact).length ? s.grant.impact
      : Object.fromEntries((m?.impactMetrics ?? []).map((x) => [x.label, x.amountPerVolunteer]));
    for (const [k, v] of Object.entries(got)) impact[k] = (impact[k] ?? 0) + v;
    const p = province.get(s.userId) || "—";
    const r = regions.get(p) ?? { missions: 0, hours: 0, people: new Set<string>() };
    r.missions++; r.hours += h; r.people.add(s.userId); regions.set(p, r);
    if ((s.reviewedAt ?? s.timestamp) >= since) { mMissions++; mHours += h; monthPeople.add(s.userId); }
  }
  return {
    at: new Date(now).toISOString(),
    total: {
      missions: missionsDone, hours: round1(hours), people: people.size, organizations: orgs.size,
      impact: Object.entries(impact).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([label, amount]) => ({ label, amount: round1(amount) })),
    },
    month: { missions: mMissions, hours: round1(mHours), people: monthPeople.size },
    regions: [...regions.entries()].map(([p, r]) => ({ province: p, missions: r.missions, hours: round1(r.hours), people: r.people.size }))
      .sort((a, b) => b.hours - a.hours),
  };
}
