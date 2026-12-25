"use client";
import { api14 } from "@/lib/store/api14";
import { downloadIcs } from "@/lib/export";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { DEFAULT_RADIUS_M } from "@/lib/domain/checks";
import { levelTitleKey } from "@/lib/domain/rewards";
import type { GpsFix } from "@/lib/domain/types";
import { useErrorText, useFmt, useI18n } from "@/lib/i18n";
import { api } from "@/lib/store/api";
import { useApi } from "@/lib/store/hooks";
import { getPosition } from "@/lib/store/media";
import { EvidenceForm } from "./evidence-form";
import { AiReviewBox } from "./review-queue";
import { SignalDialog } from "./signals";
import { Icon } from "./icons";
import { useMe } from "./providers";
import { WaitBox } from "./care/wait-box";
import { RoutePanel } from "./route-panel";
import { TileMap } from "./tile-map";
import { RateDialog, ReportButton, SkillChips } from "./v6-bits";
import { api6 } from "@/lib/store/api6";
import { saveForOffline, isSavedOffline } from "@/lib/store/outbox";
import { REMINDER_KINDS, type ReminderKind } from "@/lib/domain/reminders";
import {
  Avatar, Button, ButtonLink, CategoryTag, Coins, DifficultyTag, Dialog, Empty, Notice, Skeleton, Status, VerificationStatusTag, useToast,
} from "./ui";

export function MissionDetail({ id, inApp }: { id: string; inApp: boolean }) {
  const { t, lang } = useI18n();
  // v14 · proposal 13: the organization's text in the reader's language, on request
  const [tr, setTr] = useState<{ description: string; requirements: string; safety: string; equipment: string } | null>(null);
  const [trBusy, setTrBusy] = useState(false);
  const f = useFmt();
  const errText = useErrorText();
  const toast = useToast();
  const { me } = useMe();
  const q = useApi(() => api.getMission(id), [id]);
  const st = useApi(() => api.missionState(id), [id]);
  const [busy, setBusy] = useState<string | null>(null);
  const [invite, setInvite] = useState(false);
  const [signal, setSignal] = useState(false);
  const [fix, setFix] = useState<GpsFix | null>(null);
  const params = useSearchParams();
  const teamParam = inApp ? params.get("team") : null;
  const rateParam = params.get("rate") === "1";
  const toRate = useApi(() => (inApp ? api6.ratingsToGive() : Promise.resolve([])), [id]);
  const fit = useApi(() => api6.skillFits([id]), [id]);
  const [rating, setRating] = useState(false);
  const [offline, setOffline] = useState(false);
  useEffect(() => { setOffline(isSavedOffline(id)); }, [id]);
  useEffect(() => {
    const r = params.get("r");
    if (r && (REMINDER_KINDS as readonly string[]).includes(r)) void api6.reminderOpened(id, r as ReminderKind);
  }, [id, params]);
  const rateItem = toRate.data?.find((x) => x.missionId === id) ?? null;
  useEffect(() => { if (rateParam && rateItem) setRating(true); }, [rateParam, rateItem]);

  if (q.loading && !q.data) return <Skeleton rows={4} height={120} />;
  if (!q.data) return <div className="card"><Empty icon="flag" title={t("md.notFound")} action={<ButtonLink href={inApp ? "/app/map?view=list&tab=explore" : "/missions"}>{t("md.back")}</ButtonLink>} /></div>;

  const m = q.data.mission;
  const s = st.data;
  const p = s?.participant;
  const joined = p?.status === "accepted";
  const sub = s?.submission ?? null;
  const started = Boolean(p?.startedAt);
  const startsIn = Date.parse(m.date) - Date.now();
  const canStart = startsIn <= 2 * 3_600_000;
  const radius = m.radiusM ?? DEFAULT_RADIUS_M;

  const act = async (key: string, fn: () => Promise<unknown>, ok?: string) => {
    setBusy(key);
    try { await fn(); if (ok) toast(ok); } catch (e) { toast(errText(e), "error"); } finally { setBusy(null); }
  };
  const start = () => act("start", async () => {
    const gps = await getPosition(10_000).catch(() => null);
    if (gps) setFix(gps);
    await api.startMission(m.id, gps);
  }, t("md.startedToast"));

  const spots = Math.max(0, m.capacity - m.participantsCount);

  return (
    <div className="stack g24 enter">
      <div className="stack g12">
        <Link href={inApp ? (joined ? "/app/map?view=list&tab=active" : "/app/map?view=list&tab=explore") : "/missions"} className="row g8 t-small secondary" style={{ width: "fit-content" }}>
          <Icon name="arrowLeft" size={16} /> {inApp && joined ? t("nav.myMissions") : t("md.back")}
        </Link>
        <div className="row g12 wrap">
          <CategoryTag category={m.category} withIcon />
          <DifficultyTag difficulty={m.difficulty} />
          {m.micro ? <Status tone="info">{t("mic.title")}</Status> : m.source === "agent" && <Status tone="info">{t("md.agentMission")}</Status>}
          {m.isDemo && <Status tone="neutral">{t("md.demo")}</Status>}
          {(fit.data?.[m.id] ?? 0) > 0 && <Status tone="ok">{t("sk.fitsYou")}</Status>}
          {m.status !== "published" && <Status tone="neutral">{t(`ms.${m.status}`)}</Status>}
        </div>
        <h1 className="t-h1" style={{ maxWidth: 820 }}>{m.title}</h1>
        <div className="row g20 wrap t-small secondary">
          <span className="row g8"><Icon name="pin" size={16} />{m.location}</span>
          <span className="row g8"><Icon name="calendar" size={16} />{f.dayTime(m.date)}</span>
          <span className="row g8"><Icon name="clock" size={16} />{f.duration(m.duration)}</span>
          {m.organizationName && (inApp && m.source !== "agent"
            ? <Link href={`/app/orgs/${m.organizationId}`} className="row g8 link"><Icon name="building" size={16} />{m.organizationName}</Link>
            : <span className="row g8"><Icon name="building" size={16} />{m.organizationName}</span>)}
        </div>
      </div>

      <div className="split-wide">
        <div className="stack g24" style={{ minWidth: 0 }}>
          {joined && started && m.coordinates && sub?.verificationStatus !== "approved" ? (
            <section className="card pad stack g12">
              <h2 className="t-h2">{t("md.route")}</h2>
              <RoutePanel target={m.coordinates} radiusM={radius} onFix={setFix} />
            </section>
          ) : m.coordinates ? (
            <section className="stack g8">
              <TileMap height={260} markers={[{ ...m.coordinates, kind: "target" }]} animateRoute={false} />
              <span className="t-meta">{t("md.radius", { m: radius })}</span>
            </section>
          ) : null}

          {joined && started && sub?.verificationStatus !== "approved" && sub?.verificationStatus !== "rejected" && (!sub || sub.verificationStatus === "needs_more_info") && (
            <section className="card pad-lg stack g16" id="evidence">
              <h2 className="t-h2">{t("md.evidence")}</h2>
              {sub?.verificationStatus === "needs_more_info" && <Notice tone="info"><strong>{t("md.reviewerAsks")}</strong> {sub.reviewNote}</Notice>}
              <EvidenceForm mission={m} resubmission={Boolean(sub)} lastFix={fix} />
            </section>
          )}

          {m.cover && <img src={m.cover} alt={m.location} className="md-cover14" />}
          <section className="stack g12">
            <div className="row between g8 wrap">
              <h2 className="t-h2">{t("md.about")}</h2>
              <Button size="sm" variant="ghost" icon="globe" loading={trBusy} onClick={async () => {
                if (tr) { setTr(null); return; }
                setTrBusy(true);
                const out = await api14.translate([m.description, m.requirements, m.safety, m.equipment], lang).catch(() => null);
                setTrBusy(false);
                if (!out) { toast(t("tr.off"), "error"); return; }
                setTr({ description: out[0], requirements: out[1], safety: out[2], equipment: out[3] });
              }}>{tr ? t("tr.original") : t("tr.do")}</Button>
            </div>
            <p className="prose">{tr?.description ?? m.description}</p>
            {m.whyHere && <p className="t-small secondary row g8" style={{ alignItems: "flex-start" }}><Icon name="radar" size={16} style={{ marginTop: 2 }} />{m.whyHere}</p>}
          </section>

          {(m.skillsWanted?.length ?? 0) > 0 && (
            <section className="stack g8">
              <h2 className="t-h2">{t("sk.wanted")}</h2>
              <SkillChips ids={m.skillsWanted!.map((w) => w.skillId)} />
              {m.skillsWanted!.some((w) => w.required) && <span className="t-small muted">{t("sk.requiredNote")}</span>}
            </section>
          )}

          {(m.checklist?.length ?? 0) > 0 && (
            <section className="stack g12">
              <h2 className="t-h2">{t("md.steps")}</h2>
              <ol className="stack g8">
                {m.checklist!.map((c, i) => (
                  <li key={c} className="row g12" style={{ alignItems: "flex-start" }}>
                    <span className="t-meta" style={{ width: 20, paddingTop: 2 }}>{i + 1}</span>
                    <span className="secondary">{c}</span>
                  </li>
                ))}
              </ol>
            </section>
          )}

          <section className="grid cols-3">
            {[["md.requirements", tr?.requirements ?? m.requirements], ["md.safety", tr?.safety ?? m.safety], ["md.equipment", tr?.equipment ?? m.equipment]].filter(([, v]) => v).map(([k, v]) => (
              <div key={k} className="inset" style={{ padding: 16 }}>
                <h3 className="t-small" style={{ fontWeight: 500, marginBottom: 6 }}>{t(k)}</h3>
                <p className="t-small secondary">{v}</p>
              </div>
            ))}
          </section>
        </div>

        <aside className="stack g16" style={{ position: "sticky", top: 24 }}>
          <div className="card pad stack g16">
            <div className="stack g8">
              <span className="t-small secondary">{t("md.reward")}</span>
              <div className="row g16">
                <span className="stat-value">+{m.rewardXP} <span style={{ fontSize: 16 }}>XP</span></span>
                <Coins value={`+${m.rewardPoints}`} size={20} className="t-h2" />
              </div>
              {!m.micro && <span className="t-small muted">{t("md.rewardNote", { d: t(`diff.${m.difficulty}`) })}</span>}
            </div>
            <hr className="hr" />
            {m.source !== "agent" && (
              <div className="row between t-small">
                <span className="secondary">{t("md.spots")}</span>
                <span className="num">{m.participantsCount} / {m.capacity}</span>
              </div>
            )}
            <div className="row between t-small">
              <span className="secondary">{t("md.deadline")}</span>
              <span>{f.date(m.deadline)}</span>
            </div>

            {/* actions */}
            {!me ? (
              <ButtonLink href={`/login?next=/app/missions/${m.id}`} variant="primary" block>{t("md.signInToJoin")}</ButtonLink>
            ) : q.data.canManage ? (
              <ButtonLink href={`/org/missions/${m.id}`} variant="secondary" block icon="settings">{t("md.manage")}</ButtonLink>
            ) : me.role !== "volunteer" ? null : !inApp ? (
              <ButtonLink href={`/app/missions/${m.id}`} variant="primary" block>{t("md.openInApp")}</ButtonLink>
            ) : !joined ? (
              <div className="stack g8">
                {!s?.emailVerified && <Notice tone="warn">{t("md.verifyFirst")} <Link className="link" href="/verify-email">{t("md.verifyLink")}</Link></Notice>}
                {teamParam && spots > 0 && m.status === "published" && (
                  <Button variant="primary" size="lg" block icon="users" loading={busy === "team"} onClick={() => act("team", () => api6.joinTeam(m.id, teamParam), t("tm2.joined"))}>{t("tm2.joinTeam")}</Button>
                )}
                {spots === 0 && m.status === "published" && m.source !== "agent" && s && Date.parse(m.deadline) > Date.now() && p?.status !== "rejected" ? <WaitBox missionId={m.id} /> : <Button variant="primary" size="lg" block disabled={spots === 0 || m.status !== "published"} loading={busy === "join"}
                  onClick={() => act("join", () => api.joinMission(m.id), t("md.joinedToast"))}>
                  {spots === 0 ? t("m.full") : t("md.join")}
                </Button>}
              </div>
            ) : sub ? (
              <div className="stack g12">
                <div className="row between"><span className="t-small secondary">{t("md.yourEvidence")}</span><VerificationStatusTag status={sub.verificationStatus} /></div>
                {sub.verificationStatus === "pending" && m.source === "agent" && !sub.aiReview && (
                  <div className="stack g8">
                    <p className="t-small secondary row g8"><span className="spinner" aria-hidden />{t("md.aiChecking")}</p>
                    <Button size="sm" variant="ghost" icon="refresh" loading={busy === "ai"} onClick={() => act("ai", () => api.runAiReview(sub.id))}>{t("md.aiRetry")}</Button>
                  </div>
                )}
                {sub.verificationStatus === "pending" && (m.source !== "agent" || sub.aiReview?.decision === "escalated" || sub.aiReview?.audit === "overturned") && <p className="t-small secondary">{m.source === "agent" ? t("md.pendingAgent") : t("md.pendingOrg")}</p>}
                {sub.aiReview && sub.aiReview.decision !== "escalated" && <AiReviewBox r={sub.aiReview} />}
                {sub.verificationStatus === "approved" && <Notice tone="ok">{t("md.approvedNote")}</Notice>}
                {sub.verificationStatus === "approved" && (sub.teamBonusXp ?? 0) > 0 && <Notice tone="ok">{t("tm2.bonusGot", { xp: sub.teamBonusXp ?? 0 })}</Notice>}
                {rateItem && <Button icon="award" block onClick={() => setRating(true)}>{t("rat.rateMission")}</Button>}
                {sub.verificationStatus === "rejected" && <Notice tone="bad">{sub.reviewNote}</Notice>}
              </div>
            ) : !started ? (
              <div className="stack g8" id="start">
                <Button variant="primary" size="lg" block icon="route" disabled={!canStart} loading={busy === "start"} onClick={start}>{t("md.start")}</Button>
                <span className="t-small muted">{canStart ? t("md.startHint") : t("md.startsIn", { when: f.relative(m.date) })}</span>
              </div>
            ) : (
              <div className="stack g8">
                <a href="#evidence" className="btn btn-primary btn-lg btn-block"><Icon name="camera" />{t("md.goEvidence")}</a>
                <Button icon="zap" block onClick={() => setSignal(true)}>{t("sg.call")}</Button>
              </div>
            )}

            {/* v14 · proposal 8: after joining, the next steps are right here: calendar, the way there, the reminder */}
            {inApp && joined && !sub && !started && Date.parse(m.date) > Date.now() - 3_600_000 && (
              <div className="card pad stack g8 next14">
                <strong className="row g8"><Icon name="check" size={18} />{t("nx.title")}</strong>
                <span className="t-small secondary">{t("nx.body", { when: f.dayTime(m.date) })}</span>
                <div className="row g8 wrap">
                  <Button size="sm" icon="calendar" onClick={() => downloadIcs({ id: m.id, title: m.title, start: m.date, minutes: m.duration, place: m.location, url: `${location.origin}/app/missions/${m.id}`, note: t("nx.icsNote") })}>{t("nx.calendar")}</Button>
                  {m.coordinates && <a className="btn btn-secondary btn-sm" href={`https://www.google.com/maps/dir/?api=1&destination=${m.coordinates.lat},${m.coordinates.lng}`} target="_blank" rel="noreferrer"><Icon name="map" size={16} />{t("nx.route")}</a>}
                </div>
              </div>
            )}
            {inApp && joined && !sub && (
              <div className="row g8">
                <Button size="sm" icon="userPlus" onClick={() => setInvite(true)} className="grow">{t("md.invite")}</Button>
                {m.source !== "agent" && <Button size="sm" icon="users" loading={busy === "group"} onClick={() => act("group", async () => { const n = await api6.inviteGroupToMission(m.id); toast(t("tm2.groupSent", { n })); })}>{t("tm2.inviteGroup")}</Button>}
                {m.source === "agent"
                  ? <Button size="sm" variant="ghost" loading={busy === "drop"} onClick={() => act("drop", () => api.dropAgentMission(m.id))}>{t("md.drop")}</Button>
                  : <Button size="sm" variant="ghost" loading={busy === "leave"} onClick={() => act("leave", () => api.leaveMission(m.id), t("md.leftToast"))}>{t("md.leave")}</Button>}
              </div>
            )}
          </div>

          {inApp && (
            <div className="row g8 wrap">
              <Button size="sm" variant="ghost" icon={offline ? "check" : "download"} onClick={() => { saveForOffline(m); setOffline(true); toast(t("ofl.saved")); }}>{offline ? t("ofl.savedShort") : t("ofl.save")}</Button>
              {me && !q.data.canManage && <ReportButton type="mission" id={m.id} small label />}
            </div>
          )}

          {inApp && joined && (s?.team.length ?? 0) > 0 && (
            <div className="card pad stack g12">
              <h3 className="t-h3">{t("md.team")}</h3>
              {s!.team.map((pp) => (
                <Link key={pp.id} href={`/app/people/${pp.id}`} className="row g12">
                  <Avatar name={pp.fullName} src={pp.avatar} size={32} />
                  <span className="stack"><span style={{ fontSize: 14 }}>{pp.fullName}</span><span className="t-small muted">{t("lvl.short", { n: pp.level })} · {t(levelTitleKey(pp.level))}</span></span>
                </Link>
              ))}
              <span className="t-small muted">{t("md.teamBonus")}</span>
            </div>
          )}
        </aside>
      </div>

      {inApp && me?.role === "volunteer" && !joined && !q.data.canManage && spots > 0 && m.status === "published" && (
        <div className="md-bar">
          <span className="stack"><b className="num">+{m.rewardXP} XP</b><span className="t-small secondary">{m.rewardPoints} Fixcoin</span></span>
          <Button variant="primary" loading={busy === "join"} onClick={() => act("join", () => api.joinMission(m.id), t("md.joinedToast"))}>{t("md.join")}</Button>
        </div>
      )}

      {rating && rateItem && <RateDialog open onClose={() => { setRating(false); toRate.reload(); }} kind="vol_to_org" missionId={m.id} toId={rateItem.orgId} name={rateItem.orgName} />}
      <InviteDialog open={invite} onClose={() => setInvite(false)} missionId={m.id} friends={s?.friends ?? []} />
      {inApp && <SignalDialog open={signal} onClose={() => setSignal(false)} missionId={m.id} presetPlace={m.location} />}
    </div>
  );
}

function InviteDialog({ open, onClose, missionId, friends }: { open: boolean; onClose: () => void; missionId: string; friends: { id: string; fullName: string; avatar: string | null; level: number }[] }) {
  const { t } = useI18n();
  const toast = useToast();
  const errText = useErrorText();
  const [sent, setSent] = useState<string[]>([]);
  return (
    <Dialog open={open} onClose={onClose} title={t("md.inviteTitle")}>
      {friends.length === 0 ? (
        <Empty icon="users" title={t("md.noFriends")} action={<ButtonLink href="/app/chat?find=1" variant="primary">{t("md.findFriends")}</ButtonLink>} />
      ) : (
        <div className="stack g8">
          <p className="t-small secondary" style={{ marginBottom: 8 }}>{t("md.inviteBody")}</p>
          {friends.map((fr) => (
            <div key={fr.id} className="row g12">
              <Avatar name={fr.fullName} src={fr.avatar} size={32} />
              <span className="grow">{fr.fullName}</span>
              <Button size="sm" variant={sent.includes(fr.id) ? "ghost" : "secondary"} disabled={sent.includes(fr.id)} icon={sent.includes(fr.id) ? "check" : "send"}
                onClick={async () => {
                  try { await api.inviteToMission(fr.id, missionId); setSent((x) => [...x, fr.id]); toast(t("md.inviteSent")); } catch (e) { toast(errText(e), "error"); }
                }}>
                {sent.includes(fr.id) ? t("md.sent") : t("md.send")}
              </Button>
            </div>
          ))}
        </div>
      )}
    </Dialog>
  );
}
