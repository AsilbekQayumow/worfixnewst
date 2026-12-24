"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { BattlePanel, BoostBar, DailyChest, DuelsPanel, GameBadgeShelf, LookLocker, QuestList, SeasonPass } from "./game";
import { ButtonLink, Coins, Skeleton, Tabs } from "./ui";
import { useI18n } from "@/lib/i18n";
import { api7 } from "@/lib/store/api7";
import { useApi } from "@/lib/store/hooks";

export const PLAY_TABS = ["today", "season", "looks", "battle", "duels", "badges"] as const;
export type PlayTab = (typeof PLAY_TABS)[number];

/** v13: the game now lives inside Chat (Chats · Groups · Play): today's chest and quests, season pass, looks, battle, duels, badges. */
export function PlayView() {
  const { t } = useI18n();
  const router = useRouter();
  const raw = useSearchParams().get("p");
  const tab: PlayTab = (PLAY_TABS as readonly string[]).includes(raw ?? "") ? (raw as PlayTab) : "today";
  const q = useApi(() => api7.game(null));
  const g = q.data;
  return (
    <div className="stack g20 enter play7">
      <div className="row between g12 wrap">
        <p className="t-small secondary" style={{ maxWidth: 520 }}>{t("g.sub")}</p>
        <div className="row g8">{g && <Coins value={g.me.points} size={18} />}<ButtonLink href="/app/wrapped" size="sm" icon="share">{t("wr.short")}</ButtonLink></div>
      </div>
      <Tabs value={tab} onChange={(v) => router.replace(`/app/play?p=${v}`)} items={PLAY_TABS.map((v) => ({ value: v, label: t(`g.tab.${v}`), count: v === "duels" ? (g?.duels.filter((d) => d.status === "pending" && !d.mine).length || undefined) : undefined }))} />
      {!g ? <Skeleton rows={3} height={90} /> : (
        <>
          {tab === "today" && (
            <div className="stack g20">
              <section className="card pad daily7-card"><DailyChest g={g} /></section>
              {g.boostUntil && <BoostBar until={g.boostUntil} />}
              <section className="card pad"><QuestList g={g} /></section>
              <section className="card pad row between g12 wrap">
                <span className="stack g4"><strong>{t("g.mapTitle")}</strong><span className="t-small secondary">{t("g.mapBody", { n: g.limit.used, max: 15 })}</span></span>
                <ButtonLink href="/app/map" variant="primary" icon="map">{t("g.findChests")}</ButtonLink>
              </section>
            </div>
          )}
          {tab === "season" && <SeasonPass g={g} />}
          {tab === "looks" && <LookLocker g={g} />}
          {tab === "battle" && <BattlePanel g={g} />}
          {tab === "duels" && <DuelsPanel g={g} />}
          {tab === "badges" && <section className="card pad"><GameBadgeShelf g={g} /></section>}
        </>
      )}
    </div>
  );
}
