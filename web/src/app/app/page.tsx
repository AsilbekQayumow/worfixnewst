"use client";
import dynamic from "next/dynamic";
import { useEffect } from "react";
import { api6 } from "@/lib/store/api6";
import { ChallengeCard, EmergencyBanner, RatingsToGive } from "@/components/v6-bits";
import { FollowedMissions } from "@/components/follow-row";
import { PulseCounter } from "@/components/results";
import { AnnouncementBanner } from "@/components/admin-comms";
import Link from "next/link";
import { Medal } from "@/components/achievements";
import { GroupSpot } from "@/components/group-bits";
import { Icon } from "@/components/icons";
import { MissionCard } from "@/components/mission-card";
import { Object3D } from "@/components/object3d";
import { useMe } from "@/components/providers";
import { Avatar, ButtonLink, Coins, Empty, Notice, Progress, Skeleton, Status, VerificationStatusTag } from "@/components/ui";
import { levelProgress, levelTitleKey } from "@/lib/domain/rewards";
import { NewsStrip } from "@/components/news";
import { SignalRow } from "@/components/signals";
import { useFmt, useI18n } from "@/lib/i18n";
import { api, isVerifiedAccount } from "@/lib/store/api";
import { useApi } from "@/lib/store/hooks";
import { api7 } from "@/lib/store/api7";
import { GameHomeCard } from "@/components/game";
import { CountUp } from "@/components/motion";
import { TileScene } from "@/components/scenes";
import { WavingFlag } from "@/components/waving-flag";
import { NewYearHub } from "@/components/winter/hub";
import { useSeason } from "@/components/winter/season";

const MicroStrip = dynamic(() => import("@/components/care/micro").then((m) => m.MicroStrip), { ssr: false, loading: () => <Skeleton rows={1} height={264} /> });
const CareCards = dynamic(() => import("@/components/care/micro").then((m) => m.CareCards), { ssr: false });

export default function Home() {
  const { t, lang } = useI18n();
  const f = useFmt();
  const { me } = useMe();
  const q = useApi(() => api.myInsights());
  const signals = useApi(() => api.helpSignals());
  const game = useApi(() => api7.game(null));
  const ground = useApi(() => api.myTerritory());
  const flags = useApi(() => api.flagGallery());
  const { winter } = useSeason();
  if (!me) return null;
  const lp = levelProgress(me.xp);
  const d = q.data;

  // v10: the week's favourite flag
  const weekFlag = flags.data?.find((x) => x.likes > 0) ?? null;
  return (
    <div className="stack g24 enter home5">
      <section className="hm">
        <div className="hm-copy">
          <div className="stack g4">
            <h1 className="t-h1">{t("h5.hello", { name: me.fullName.split(/\s+/)[0] })}</h1>
            <p className="secondary">{ground.data && ground.data.areaM2 > 0 ? t("h5.ground", { area: f.area(ground.data.areaM2) }) : t("h5.noGround")}</p>
          </div>
          <Link href="/app/profile" className="hm-level">
            <span className="row between g8"><strong>{t(levelTitleKey(lp.level))}, {t("lvl.long", { n: lp.level })}</strong><span className="t-small secondary num">{t("home.app.xpToNext", { n: f.num(lp.next - me.xp), level: lp.level + 1 })}</span></span>
            <Progress value={lp.fraction} />
          </Link>
          <div className="hm-actions">
            <ButtonLink href="/app/missions?agent=1" variant="primary" icon="radar">{t("home.app.agent")}</ButtonLink>
            <ButtonLink href="/app/map" variant="secondary" icon="map">{t("nav.map")}</ButtonLink>
          </div>
        </div>
        <Link href="/app/map" className="hm-model" aria-label={t("nav.map")}>
          <TileScene flag={me.look?.pixel} />
        </Link>
      </section>

      <div className="bento">
        <Link href="/app/play" className="pop pop-sun" title={t("home.app.streakHint")}><Object3D name="flame" /><b><CountUp value={me.streak} duration={700} /></b>{t("h5.streak")}</Link>
        <Link href="/app/shop" className="pop pop-green"><Object3D name="fixcoin" /><b><CountUp value={me.points} duration={900} format={(n) => f.num(Math.round(n))} /></b>Fixcoin</Link>
        <Link href="/app/profile?tab=achievements" className="pop pop-violet"><Object3D name="trophy" /><b>{d ? <CountUp value={d.unlocked} duration={800} /> : 0}</b>{t("h5.badges")}</Link>
        <Link href="/app/signals?new=1" className="pop pop-coral"><Object3D name="lifebuoy" />{t("sg.call")}</Link>
      </div>

      {me.role === "volunteer" && d && <TodayFocus d={d} />}
      <EmergencyBanner />
      <AnnouncementBanner />
      {me.role === "volunteer" && <LocalReminders />}
      {me.role === "volunteer" && <RatingsToGive />}
      {!isVerifiedAccount(me) && <Notice tone="warn">{t("home.app.verify")} <Link className="link" href="/verify-email?next=/app">{t("md.verifyLink")}</Link></Notice>}
      {signals.data && signals.data.length > 0 && (
        <section className="card signals-home">
          <div className="row between g8" style={{ padding: "12px 16px 4px" }}><h2 className="t-h3 row g8"><Icon name="zap" size={18} />{t("sg.near")}</h2><Link href="/app/signals" className="t-small link">{t("a.all")}</Link></div>
          <div className="rows">{signals.data.slice(0, 3).map((s) => <SignalRow key={s.id} s={s} />)}</div>
        </section>
      )}
      {d && d.needsInfo > 0 && <Notice tone="info">{t("home.app.needsInfo", { n: d.needsInfo })} <Link className="link" href="/app/map?view=list&tab=active">{t("nav.missions")}</Link></Notice>}


      {me.role === "volunteer" && <><MicroStrip /><CareCards /></>}
      {me.role === "volunteer" && <div className="spots5"><MapSpot /><GroupSpot /></div>}
      {me.role === "volunteer" && <ChallengeCard />}

      <div className="split-wide">
        <div className="stack g24" style={{ minWidth: 0 }}>
          <section>
            <div className="section-title"><h2 className="t-h2">{t("h5.today")}</h2><Link href="/app/map?view=list&tab=explore" className="t-small link">{t("a.all")}</Link></div>
            {!d ? <Skeleton rows={2} height={160} /> : d.forYou.length === 0 ? (
              <div className="card"><Empty icon="radar" title={t("home.app.noneNear")} action={<ButtonLink href="/app/missions?agent=1" variant="primary" icon="radar">{t("home.app.agent")}</ButtonLink>} /></div>
            ) : (
              <div className="mstrip">{d.forYou.map((m) => <MissionCard key={m.id} m={m} href={`/app/missions/${m.id}`} />)}</div>
            )}
          </section>
          <section>
            <div className="section-title"><h2 className="t-h2">{t("home.app.active")}</h2><Link href="/app/map?view=list&tab=active" className="t-small link">{t("a.all")}</Link></div>
            {!d ? <Skeleton rows={2} /> : d.active.length === 0 ? (
              <div className="card"><Empty icon="flag" title={t("home.app.noActive")} body={t("home.app.noActiveBody")} action={<ButtonLink href="/app/map?view=list&tab=explore" variant="primary">{t("nav.explore")}</ButtonLink>} /></div>
            ) : (
              <div className="card rows">
                {d.active.map(({ mission: m, participant: p, status }) => (
                  <Link key={m.id} href={`/app/missions/${m.id}`} className="row-item">
                    <span className={`cat-${m.category}`}><span className="cat-dot" /></span>
                    <span className="stack grow" style={{ minWidth: 0 }}>
                      <span className="clamp2" style={{ fontWeight: 500 }}>{m.title}</span>
                      <span className="t-small secondary truncate">{f.dayTime(m.date)} · {m.location}</span>
                    </span>
                    {status ? <VerificationStatusTag status={status} /> : p.startedAt ? <Status tone="info">{t("ms.inProgress")}</Status> : <Status tone="neutral">{t("ms.joined")}</Status>}
                    <Icon name="chevronRight" size={16} className="muted" />
                  </Link>
                ))}
              </div>
            )}
          </section>

          <FollowedMissions />
        </div>

        <aside className="stack g16">
          {d?.next && (
            <Link href="/app/profile?tab=achievements" className="card pad row g12">
              <Medal a={d.next} />
              <span className="stack g4 grow" style={{ minWidth: 0 }}>
                <span className="t-small secondary">{t("home.app.nextAch")}</span>
                <span style={{ fontWeight: 500 }}>{d.next.title[lang]}</span>
                <Progress value={d.next.fraction} />
                <span className="t-meta">{d.next.current} / {d.next.goal}</span>
              </span>
            </Link>
          )}
          <section className="card pad stack g12">
            <div className="row between"><h2 className="t-h3">{t("home.app.board")}</h2><Link href="/app/chat?find=1" className="t-small link">{t("fr.find")}</Link></div>
            {!d ? <Skeleton rows={3} height={32} /> : d.board.length <= 1 ? <p className="t-small secondary">{t("home.app.boardEmpty")}</p> : (
              <ol className="stack g8">
                {d.board.map((p, i) => (
                  <li key={p.id}>
                    <Link href={p.isMe ? "/app/profile" : `/app/people/${p.id}`} className="row g12">
                      <span className="t-meta" style={{ width: 16 }}>{i + 1}</span>
                      <Avatar name={p.fullName} src={p.avatar} size={28} />
                      <span className="grow truncate" style={{ fontSize: 14, fontWeight: p.isMe ? 500 : 400 }}>{p.isMe ? t("a.you") : p.fullName}</span>
                      <span className="t-meta">{f.num(p.xp)} XP</span>
                    </Link>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </aside>
      </div>

      {/* v14: the game follows the real work instead of competing with it at the top */}
      {me.role === "volunteer" && game.data && <GameHomeCard g={game.data} />}
      {winter && me.role === "volunteer" && <NewYearHub />}
      {weekFlag && (
        <Link href="/app/flags" className="card home-flag-card">
          <WavingFlag data={weekFlag.data} className="wflag-s" />
          <span className="stack g4" style={{ minWidth: 0 }}>
            <span className="t-meta row g4"><Icon name="trophy" size={13} />{t("pf.week")}</span>
            <strong className="truncate">{weekFlag.name}</strong>
            <span className="t-small secondary">{t("pf.likes", { n: weekFlag.likes })}</span>
          </span>
          <Icon name="chevronRight" size={18} />
        </Link>
      )}

      <PulseCounter />
      <NewsStrip />
    </div>
  );
}

/** v3.2: the way into the territory game from Home. */
function MapSpot() {
  const { t } = useI18n();
  const f = useFmt();
  const q = useApi(() => api.myTerritory());
  if (!q.data) return null;
  const has = q.data.areaM2 > 0;
  return (
    <Link href="/app/map" className="card pad row g12 map-spot">
      <span className="map-spot-art" aria-hidden><svg viewBox="0 0 48 48"><path d="M10 30c3-9 9-15 18-16s11 7 9 13-9 11-17 10-11-1-10-7Z" /><circle cx="24" cy="25" r="2.6" /></svg></span>
      <span className="stack grow" style={{ minWidth: 0 }}>
        <strong>{has ? t("home.mapYours", { area: f.area(q.data.areaM2), rank: q.data.rank ?? "—" }) : t("home.mapCta")}</strong>
        <span className="t-small secondary">{t("home.mapCtaBody")}</span>
      </span>
      <Icon name="chevronRight" size={16} className="muted" />
    </Link>
  );
}

/** v6 · feature 4: in local demo mode the reminders run here (in Firebase mode the Worker cron sends them). */
function LocalReminders() {
  useEffect(() => { void api6.runLocalReminders().catch(() => undefined); }, []);
  return null;
}

/** v14 · "What do I do today?": one clear next step at the top: my next mission, or the best one near me. */
function TodayFocus({ d }: { d: NonNullable<ReturnType<typeof useInsights>> }) {
  const { t } = useI18n();
  const f = useFmt();
  // without a mission of my own the list below already answers "what today", so this card is only for my next one
  const next = d.active.filter(({ mission: m, status }) => !status && Date.parse(m.date) > Date.now() - 6 * 3_600_000)
    .sort((a, b) => Date.parse(a.mission.date) - Date.parse(b.mission.date))[0]?.mission;
  const m = next;
  if (!m) return null;
  // v14 · proposal 9: on the day, within two hours of the start, the card becomes the "I'm here" check-in
  const now = next && Date.parse(m.date) - Date.now() <= 2 * 3_600_000;
  return (
    <Link href={`/app/missions/${m.id}${now ? "#start" : ""}`} className="card today14" data-mine={next ? "" : undefined} data-now={now || undefined}>
      <span className="today14-k t-meta">{now ? t("td.now") : next ? t("td.next") : t("td.pick")}</span>
      <strong className="today14-t clamp2">{m.title}</strong>
      <span className="t-small secondary truncate">{f.dayTime(m.date)} · {m.location}</span>
      <span className="btn btn-primary btn-sm today14-go">{now ? t("td.here") : next ? t("td.open") : t("td.join")}<Icon name="chevronRight" size={16} /></span>
    </Link>
  );
}
const useInsights = () => useApi(() => api.myInsights()).data;
