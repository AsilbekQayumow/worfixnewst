"use client";
import { Suspense } from "react";
import { PageHead } from "@/components/shell";
import { PlayView } from "@/components/play-view";
import { ReferralCard } from "@/components/referral-card";
import { ButtonLink, Skeleton } from "@/components/ui";
import { useI18n } from "@/lib/i18n";

/** v14: the game has its own place again (it was a tab inside Chat, where nobody looks for a game). */
export default function PlayPage() {
  const { t } = useI18n();
  return (
    <div className="stack g20">
      <PageHead title={t("nav.play")} actions={<ButtonLink href="/app/rating" size="sm" icon="trophy">{t("nav.rating")}</ButtonLink>} />
      <Suspense fallback={<Skeleton rows={3} height={90} />}><PlayView /></Suspense>
      <ReferralCard />
    </div>
  );
}
