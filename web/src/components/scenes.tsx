"use client";
import { FLAG_ART } from "@/lib/game/flag-art";
import { FlagOn, type FlagCorners } from "./waving-flag";
import places from "./scenes.json";

type Spots = Record<string, FlagCorners>;

/** One block of the neighbourhood as an object. The flag on it is live: the person's own one, if they drew it. */
export function TileScene({ flag }: { flag?: string | null }) {
  return (
    <span className="scene">
      <img src="/brand/tile.webp" alt="" width={1045} height={1045} />
      <FlagOn data={flag || FLAG_ART.siz} on={(places.tile as unknown as Spots).siz} />
    </span>
  );
}

/** The whole neighbourhood of the landing, with four areas and their flags flying. */
export function ModelScene() {
  const spots = places.model as unknown as Spots;
  return (
    <span className="scene">
      <img src="/brand/model.webp" alt="" width={2090} height={1178} fetchPriority="high" />
      {(["siz", "timur", "jasur", "aziza"] as const).map((k) => <FlagOn key={k} data={FLAG_ART[k]} on={spots[k]} />)}
    </span>
  );
}
