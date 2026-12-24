"use client";
import { Suspense } from "react";
import { PageHead } from "@/components/shell";
import { PlayView } from "@/components/play-view";
import { ReferralCard } from "@/components/referral-card";
import { Skeleton } from "@/components/ui";
import { PlayRatingTabs } from "@/components/play-rating-tabs";
import { useI18n } from "@/lib/i18n";

/** v14: the game has its own place again (it was a tab inside Chat, where nobody looks for a game). */
export default function PlayPage() {
  const { t } = useI18n();
  return (
    <div className="stack g20">
      <PageHead title={t("nav.play")} actions={<PlayRatingTabs active="play" />} />
      <Suspense fallback={<Skeleton rows={3} height={90} />}><PlayView /></Suspense>
      <ReferralCard />
    </div>
  );
}
