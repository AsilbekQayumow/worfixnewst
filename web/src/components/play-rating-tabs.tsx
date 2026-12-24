"use client";
/** One place for the game and the leaderboard: a switch beside the title of both pages, one entry in the menu. */
import { useRouter } from "next/navigation";
import { Segmented } from "./ui";
import { useI18n } from "@/lib/i18n";

export function PlayRatingTabs({ active }: { active: "play" | "rating" }) {
  const { t } = useI18n();
  const router = useRouter();
  return <Segmented label={t("nav.playRating")} value={active} onChange={(v) => router.push(v === "play" ? "/app/play" : "/app/rating")} items={[{ value: "rating", label: t("nav.rating") }, { value: "play", label: t("nav.play") }]} />;
}
