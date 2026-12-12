/**
 * v15: how fast pages load on real phones, and a lighter mode for slow connections.
 * Lite mode (data saver on, or a 2G/3G connection) is a flag on <html data-lite>: fewer animations, no 3D buildings, no hero 3D.
 * Timings: one anonymous sample per page load (a quarter of loads), the path without ids, never anything personal.
 */
import { FIREBASE } from "./store/db";

type Conn = { saveData?: boolean; effectiveType?: string; addEventListener?: (t: string, f: () => void) => void; removeEventListener?: (t: string, f: () => void) => void };
const conn = (): Conn | undefined => (typeof navigator === "undefined" ? undefined : (navigator as Navigator & { connection?: Conn }).connection);

export function isLite(): boolean {
  const c = conn();
  if (!c) return false;
  return Boolean(c.saveData) || ["slow-2g", "2g", "3g"].includes(c.effectiveType ?? "");
}

export function initPerf(): () => void {
  const apply = () => { document.documentElement.toggleAttribute("data-lite", isLite()); };
  apply();
  const c = conn();
  c?.addEventListener?.("change", apply);
  let lcp = 0;
  let po: PerformanceObserver | null = null;
  try {
    po = new PerformanceObserver((list) => { const e = list.getEntries(); const last = e[e.length - 1]; if (last) lcp = last.startTime; });
    po.observe({ type: "largest-contentful-paint", buffered: true });
  } catch { /* not supported */ }
  let sent = false;
  const send = () => {
    if (sent || !FIREBASE || Math.random() > 0.25) return;
    sent = true;
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    const body = { path: location.pathname, ttfb: nav?.responseStart, load: nav?.loadEventEnd || undefined, lcp: lcp || undefined, lite: isLite() };
    if (!body.lcp && !body.load) return;
    void fetch("/.netlify/functions/client-perf", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), keepalive: true }).catch(() => undefined);
  };
  const onHide = () => { if (document.visibilityState === "hidden") send(); };
  document.addEventListener("visibilitychange", onHide);
  const t = setTimeout(send, 8000);
  return () => { c?.removeEventListener?.("change", apply); po?.disconnect(); document.removeEventListener("visibilitychange", onHide); clearTimeout(t); };
}
