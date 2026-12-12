/** v14 client calls: open statistics, translation, Telegram linking (server in Firebase mode, local in demo). */
import { aggregateStats, type PublicStats } from "../domain/stats";
import * as cloud from "./cloud";
import { FIREBASE, getDB, ready } from "./db";

const memo = new Map<string, string>();

export const api14 = {
  async publicStats(): Promise<PublicStats> {
    if (!FIREBASE) {
      await ready();
      const db = getDB();
      return aggregateStats(db.submissions, db.missions, db.users);
    }
    const r = await fetch("/.netlify/functions/public-stats");
    if (!r.ok) throw new Error("e.server");
    return (await r.json()) as PublicStats;
  },

  /** Mission texts in the reader's language; remembered for the session. Demo mode has no AI: it answers null. */
  async translate(texts: string[], to: string): Promise<string[] | null> {
    const keys = texts.map((x) => `${to}:${x}`);
    if (keys.every((k) => memo.has(k))) return keys.map((k) => memo.get(k)!);
    if (!FIREBASE) return null;
    const r = await cloud.callFunction("translate", { texts, to });
    if (!r.ok) return null;
    const out = ((await r.json()) as { texts?: string[] }).texts ?? null;
    out?.forEach((x, i) => memo.set(keys[i], x));
    return out;
  },

  /** A link that opens the WORFIX bot with a one-time code; null when the bot is not set up. */
  async telegramLink(): Promise<string | null> {
    if (!FIREBASE) return null;
    const r = await cloud.callFunction("telegram-link", {});
    if (!r.ok) return null;
    const { code, bot } = (await r.json()) as { code: string; bot: string };
    return `https://t.me/${bot}?start=${code}`;
  },
};
