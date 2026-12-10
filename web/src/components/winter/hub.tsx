"use client";
import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/icons";
import { Button, Skeleton } from "@/components/ui";
import { NewYearCountdown } from "./countdown";
import { AdventCalendar } from "./advent";
import { HeroPicker } from "./hero-picker";
import { GreetingCard } from "./greeting";
import { GoodDeeds } from "./good-deeds";
import { useSeason } from "./season";
import { useI18n } from "@/lib/i18n";
import { comingYear, countdown } from "@/lib/season/winter";
import { api7 } from "@/lib/store/api7";
import { useApi } from "@/lib/store/hooks";

/**
 * v13: the New Year hub lives on Home (no menu item of its own): the countdown and the gift calendar are always there,
 * the 3D hero, music and snow, the greeting card and the winter good deeds open with "More".
 */
export function NewYearHub() {
  const { t } = useI18n();
  const season = useSeason();
  const g = useApi(() => api7.game(null));
  const [more, setMore] = useState(false);
  const year = comingYear();
  const after = countdown().arrived;
  return (
    <section id="newyear" className="stack g16 ny-home" aria-label={t(after ? "ny.hubTitleAfter" : "ny.hubTitle", { year })}>
      <NewYearCountdown cta={false} compact />
      {!g.data ? <Skeleton rows={2} height={90} /> : <AdventCalendar g={g.data} onChange={g.reload} />}
      {more && (
        <div className="stack g20 enter">
          <div className="ny-split">
            <section className="card pad stack g16" aria-labelledby="hero-h">
              <div className="stack g4">
                <h2 id="hero-h" className="t-h2 row g8"><Icon name="user" size={20} />{t("hero.title")}</h2>
                <p className="t-small secondary">{t("hero.sub")}</p>
              </div>
              <HeroPicker />
              <Link href="/app/map" className="link t-small row g4" style={{ alignSelf: "center" }}><Icon name="map" size={14} />{t("hero.toMap")}</Link>
            </section>
            <div className="stack g20">
              <section className="card pad stack g16 ny-gifts" aria-labelledby="map-h">
                <div className="ny-gifts-art" aria-hidden><Icon name="sled" size={34} /></div>
                <div className="stack g4">
                  <h2 id="map-h" className="t-h2">{t("ny.mapH")}</h2>
                  <p className="t-small secondary">{t("ny.mapB")}</p>
                </div>
                <Link href="/app/map" className="btn btn-primary"><Icon name="gift" size={18} />{t("ny.toMap")}</Link>
              </section>
              <section className="card pad stack g12" aria-labelledby="mood-h">
                <h2 id="mood-h" className="t-h3">{t("ny.moodH")}</h2>
                <div className="ny-switches">
                  <Button variant={season.music ? "ink" : "secondary"} icon={season.music ? "music" : "musicOff"} onClick={season.toggleMusic} aria-pressed={season.music}>{season.music ? t("ny.musicOff") : t("ny.musicOn")}</Button>
                  <Button variant={season.snow ? "ink" : "secondary"} icon="snowflake" onClick={() => season.setSnow(!season.snow)} aria-pressed={season.snow}>{season.snow ? t("ny.snowOff") : t("ny.snowOn")}</Button>
                </div>
                <p className="t-small muted">{t("ny.musicNote")}</p>
              </section>
            </div>
          </div>
          <GreetingCard />
          <GoodDeeds year={year} />
        </div>
      )}
      <Button variant="ghost" icon="chevronDown" onClick={() => setMore((v) => !v)} aria-expanded={more} style={{ alignSelf: "center" }}>{more ? t("ny.less") : t("ny.more")}</Button>
    </section>
  );
}
