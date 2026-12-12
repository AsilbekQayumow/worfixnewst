/** v14 · proposal 18: site-wide settings the admins change in the panel (today: the season look). */
import { SEASON_DEFAULT, type SeasonConfig } from "../season/winter";
import * as cloud from "./cloud";
import { FIREBASE } from "./db";

const LOCAL = "worfix.demo.siteSeason";

export async function loadSeasonConfig(): Promise<SeasonConfig | null> {
  if (!FIREBASE) {
    try { return (JSON.parse(localStorage.getItem(LOCAL) ?? "null") as SeasonConfig | null) ?? SEASON_DEFAULT; } catch { return SEASON_DEFAULT; }
  }
  const d = await cloud.fetchDoc<SeasonConfig>("siteConfig", "season").catch(() => null);
  return d ?? SEASON_DEFAULT;
}

export async function saveSeasonConfig(cfg: SeasonConfig): Promise<void> {
  if (!FIREBASE) { localStorage.setItem(LOCAL, JSON.stringify(cfg)); return; }
  await cloud.writeDoc("siteConfig", "season", { ...cfg, updatedAt: new Date().toISOString() });
}
