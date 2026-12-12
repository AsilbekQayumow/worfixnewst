/** GET /.netlify/functions/health: 200 when the database answers and the 30-minute cron ran in the last 90 minutes. Nothing secret is shown. */
import { adminDb, adminReady } from "./admin";
import { heartbeatAgeMin } from "./admin-bot";

export async function handleHealth(): Promise<Response> {
  const t0 = Date.now();
  const out: Record<string, unknown> = { time: new Date().toISOString() };
  let ok = true;
  if (!adminReady()) { out.database = "not configured"; ok = false; }
  else {
    try {
      const age = await heartbeatAgeMin(adminDb());
      out.database = "ok";
      out.cronMinutesAgo = age;
      if (age === null || age > 90) { out.cron = "stale"; ok = false; } else out.cron = "ok";
    } catch (e) { out.database = "error"; out.error = (e as Error).message.slice(0, 120); ok = false; }
  }
  // v15: how fast the map tiles answer from here (a quick check of the tile host)
  try {
    const t1 = Date.now();
    const r = await fetch("https://tiles.openfreemap.org/styles/liberty", { method: "GET", signal: AbortSignal.timeout(2500) });
    out.mapTiles = r.ok ? "ok" : `http ${r.status}`;
    out.mapTilesMs = Date.now() - t1;
  } catch { out.mapTiles = "slow or unreachable"; }
  out.ms = Date.now() - t0;
  return Response.json({ ok, ...out }, { status: ok ? 200 : 503, headers: { "cache-control": "no-store" } });
}
