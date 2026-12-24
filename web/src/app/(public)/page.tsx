"use client";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { Object3D } from "@/components/object3d";
import { MissionCard } from "@/components/mission-card";
import { CountUp, Reveal } from "@/components/motion";
import { ModelScene, TileScene } from "@/components/scenes";
import { WavingFlag } from "@/components/waving-flag";
import { FLAG_ART } from "@/lib/game/flag-art";
import { ButtonLink, Skeleton } from "@/components/ui";
import { CATEGORIES } from "@/lib/domain/types";
import { useFmt, useI18n } from "@/lib/i18n";
import { api } from "@/lib/store/api";
import { useApi } from "@/lib/store/hooks";

const Render = ({ name, w, h }: { name: string; w: number; h: number }) =>
  <img src={`/brand/${name}.webp`} width={w} height={h} alt="" loading="lazy" decoding="async" />;

export default function Landing() {
  const { t } = useI18n();
  const f = useFmt();
  const stats = useApi(() => api.publicStats());
  const missions = useApi(() => api.listMissions({ scope: "public" }));
  const open = (missions.data ?? []).filter((m) => m.status === "published");
  const shown = stats.data ? ([
    [t("home.statActions"), stats.data.verifiedActions],
    [t("home.statHours"), stats.data.hours],
    [t("home.statOpen"), stats.data.openMissions],
    [t("home.statOrgs"), stats.data.organizations],
  ] as const).filter(([, v]) => v > 0) : [];

  return (
    <div className="lp">
      <section className="lp-hero">
        <div className="container lp-hero-copy">
          <h1 className="t-display"><span className="lp-line"><span>{t("ld.title1")}</span></span><span className="lp-line"><span>{t("ld.title2")}</span></span></h1>
          <div className="lp-hero-row">
            <p className="lp-lead">{t("ld.lead")}</p>
            <div className="row g8 wrap">
              <ButtonLink href="/register" variant="primary" size="lg">{t("ld.start")}</ButtonLink>
              <ButtonLink href="/download" variant="secondary" size="lg">{t("ld.app")}</ButtonLink>
            </div>
          </div>
        </div>
        <div className="lp-clouds" aria-hidden>{[0, 1, 2].map((i) => <img key={i} src="/brand/o/cloud.webp" alt="" width={440} height={214} />)}</div>
        <div className="lp-model" aria-hidden><ModelScene /></div>
      </section>

      <section className="lp-band" id="how">
        <div className="container lp-how">
          <div className="lp-tile" aria-hidden><TileScene /></div>
          <div>
            <h2 className="lp-h2">{t("ld.howTitle")}</h2>
            <Reveal as="ol" className="lp-steps">
              {([1, 2, 3] as const).map((n) => (
                <li key={n} style={{ ["--i" as string]: n }}><span className="num">{n}</span><div><h3 className="t-h2">{t(`ld.how${n}`)}</h3><p>{t(`ld.how${n}b`)}</p></div></li>
              ))}
            </Reveal>
          </div>
        </div>
      </section>

      {!missions.error && (!missions.data || open.length > 0) && (
        <section className="container lp-sec">
          <div className="lp-head">
            <h2 className="lp-h2">{t("home.upcoming")}</h2>
            <ButtonLink href="/missions" variant="secondary">{t("home.allMissions")}</ButtonLink>
          </div>
          {missions.data
            ? <div className="grid cols-3">{open.slice(0, 3).map((m) => <MissionCard key={m.id} m={m} href={`/missions/${m.id}`} />)}</div>
            : <Skeleton rows={2} height={180} />}
        </section>
      )}

      <section className="container lp-sec" style={{ paddingTop: 0 }}>
        <div className="lp-head"><h2 className="lp-h2">{t("ld.causesT")}</h2></div>
        <Reveal as="ul" className="lp-causes">
          {CATEGORIES.map((c, i) => (
            <li key={c} style={{ ["--i" as string]: i }}><Link href={`/missions?cat=${c}`} className={`lp-cause cat-${c}`}><strong>{t(`cat.${c}`)}</strong><span>{(() => { const n = open.filter((m) => m.category === c).length; return n > 0 ? t("ld.causeCount", { n }) : t("ld.causeSee"); })()}</span><Object3D name={c} /></Link></li>
          ))}
        </Reveal>
      </section>

      <section className="lp-flagband"><div className="container lp-sec">
        <div className="lp-head"><h2 className="lp-h2">{t("ld.flagTitle")}</h2><p className="lp-side">{t("ld.flagBody")}</p></div>
        <div className="lp-flags" aria-hidden>{(["siz", "jasur", "malika"] as const).map((k) => <WavingFlag key={k} data={FLAG_ART[k]} pole />)}</div>
      </div></section>

      <section className="lp-proof">
        <div className="container lp-proof-grid">
          <h2 className="lp-h2">{t("ld.proofTitle")}</h2>
          <div>
            <Reveal as="dl">{([1, 2, 3, 4] as const).map((n) => <div key={n} style={{ ["--i" as string]: n }}><dt>{t(`ld.proof${n}`)}</dt><dd>{t(`ld.proof${n}b`)}</dd></div>)}</Reveal>
            <p>{t("ld.proofNote")}</p>
          </div>
        </div>
        <div className="container lp-medals" aria-hidden><Render name="medals" w={2090} h={494} /></div>
        {shown.length > 0 && (
          <div className="container lp-stats">
            {shown.map(([k, v]) => <div key={k}><b><CountUp value={v} format={(n) => f.num(Math.round(n))} /></b><span>{k}</span></div>)}
            {stats.data?.includesDemoData && <p className="t-small">{t("home.demoNote")}</p>}
          </div>
        )}
      </section>

      <section className="lp-band">
        <div className="container lp-org">
          <div>
            <h2 className="lp-h2">{t("home.orgTitle")}</h2>
            <p className="lp-lead">{t("home.orgBody")}</p>
            <div className="row g8 wrap">
              <ButtonLink href="/register?type=organization" variant="primary" size="lg">{t("home.orgCta")}</ButtonLink>
              <ButtonLink href="/organizations" variant="secondary" size="lg">{t("site.orgs")}</ButtonLink>
            </div>
          </div>
          <ul className="lp-points">{(["home.org1", "home.org2", "home.org3"] as const).map((k) => <li key={k}><Icon name="check" size={20} />{t(k)}</li>)}</ul>
        </div>
      </section>
    </div>
  );
}
