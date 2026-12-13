/**
 * Expired missions clean up after themselves (cron, every 30 minutes).
 * A published / pending mission is expired once its event has ended (date + duration) plus a day's grace.
 *  • nobody joined and nothing was submitted → the mission is deleted (and the organisation's counter goes down)
 *  • somebody joined or submitted → it is only closed: the volunteers' hours and history stay intact
 * Demo (sample) missions, the GPS agent's personal missions, drafts, and already closed or cancelled missions are never touched.
 */
import type { Mission, Organization } from "../domain/types";
import type { Firestore } from "./firestore-rest";

export const EXPIRE_GRACE_MS = 24 * 3_600_000;
const MAX_PER_RUN = 150;

export function isExpired(m: Pick<Mission, "date" | "duration">, now: number): boolean {
  const start = Date.parse(m.date);
  if (!Number.isFinite(start)) return false;
  const end = start + (Number.isFinite(m.duration) ? Math.max(0, m.duration) : 0) * 60_000;
  return end + EXPIRE_GRACE_MS < now;
}

/** Which expired missions are removed and which are only closed. `involved` = ids with a participant or a submission. */
export function planExpired(missions: Mission[], involved: Set<string>, now: number): { remove: Mission[]; close: Mission[] } {
  const remove: Mission[] = [];
  const close: Mission[] = [];
  for (const m of missions) {
    if (m.isDemo || m.source === "agent") continue;
    if (m.status !== "published" && m.status !== "pending_review") continue;
    if (!isExpired(m, now)) continue;
    if (involved.has(m.id)) { if (m.status === "published") close.push(m); } else remove.push(m);
  }
  return { remove: remove.slice(0, MAX_PER_RUN), close: close.slice(0, MAX_PER_RUN) };
}

export async function runExpiredMissionCleanup(db: Firestore, now = Date.now()) {
  const missions = (await db.collection("missions").where("status", "in", ["published", "pending_review"]).get()).docs.map((d) => d.data() as Mission)
    .filter((m) => !m.isDemo && m.source !== "agent" && isExpired(m, now));
  if (!missions.length) return { expired: 0, removed: 0, closed: 0 };
  const involved = new Set<string>();
  const ids = missions.map((m) => m.id);
  for (let i = 0; i < ids.length; i += 30) {
    const chunk = ids.slice(i, i + 30);
    for (const col of ["participants", "submissions"]) {
      for (const d of (await db.collection(col).where("missionId", "in", chunk).get()).docs) involved.add((d.data() as { missionId: string }).missionId);
    }
  }
  const { remove, close } = planExpired(missions, involved, now);
  const at = new Date(now).toISOString();
  const perOrg = new Map<string, number>();
  for (const m of remove) perOrg.set(m.organizationId, (perOrg.get(m.organizationId) ?? 0) + 1);
  const ops: ((b: ReturnType<Firestore["batch"]>) => void)[] = [];
  for (const m of remove) ops.push((b) => b.delete(db.doc(`missions/${m.id}`)));
  for (const m of close) ops.push((b) => b.update(db.doc(`missions/${m.id}`), { status: "closed", updatedAt: at }));
  for (const [orgId, n] of perOrg) {
    const org = (await db.doc(`organizations/${orgId}`).get()).data() as Organization | undefined;
    if (org) ops.push((b) => b.update(db.doc(`organizations/${orgId}`), { totalMissions: Math.max(0, (org.totalMissions ?? 0) - n) }));
  }
  for (let i = 0; i < ops.length; i += 400) {
    const b = db.batch();
    for (const op of ops.slice(i, i + 400)) op(b);
    await b.commit();
  }
  return { expired: missions.length, removed: remove.length, closed: close.length };
}
