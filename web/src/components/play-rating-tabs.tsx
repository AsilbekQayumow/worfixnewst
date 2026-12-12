"use client";
/** One place for the game and the leaderboard: two tabs on top of both pages, one entry in the menu. */
import { useRouter } from "next/navigation";
import { Tabs } from "./ui";
import { useI18n } from "@/lib/i18n";

export function PlayRatingTabs({ active }: { active: "play" | "rating" }) {
  const { t } = useI18n();
  const router = useRouter();
  return <Tabs value={active} onChange={(v) => router.push(v === "play" ? "/app/play" : "/app/rating")} items={[{ value: "play", label: t("nav.play") }, { value: "rating", label: t("nav.rating") }]} />;
}
