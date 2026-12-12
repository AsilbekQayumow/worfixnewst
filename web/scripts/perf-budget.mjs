// v15: performance budget. Adds up the gzipped JavaScript each key page loads and compares it with a limit.
// Over the limit prints a GitHub warning (it does not stop the deploy); set PERF_BUDGET_FAIL=1 to make it stop.
import { readFileSync, existsSync } from "node:fs";
import { gzipSync } from "node:zlib";

const manifestPath = ".next/app-build-manifest.json";
if (!existsSync(manifestPath)) { console.log("perf-budget: no build found, skipped"); process.exit(0); }
const pages = JSON.parse(readFileSync(manifestPath, "utf8")).pages ?? {};
const LIMIT_KB = Number(process.env.PERF_BUDGET_KB ?? 700);
const check = ["/app/page", "/app/map/page", "/app/chat/page", "/app/rooms/page", "/page"];
let over = 0;
for (const p of check) {
  const files = pages[p];
  if (!files) continue;
  let bytes = 0;
  for (const f of files.filter((x) => x.endsWith(".js"))) {
    try { bytes += gzipSync(readFileSync(`.next/${f}`)).length; } catch { /* file missing */ }
  }
  const kb = Math.round(bytes / 1024);
  const bad = kb > LIMIT_KB;
  if (bad) over++;
  console.log(`${bad ? "OVER " : "ok   "} ${p.padEnd(22)} ${String(kb).padStart(5)} KB gzip (limit ${LIMIT_KB})`);
  if (bad) console.log(`::warning::${p} loads ${kb} KB of JavaScript (limit ${LIMIT_KB} KB)`);
}
process.exit(over && process.env.PERF_BUDGET_FAIL ? 1 : 0);
