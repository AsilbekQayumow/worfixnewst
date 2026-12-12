/**
 * v12: errors that happen on people's phones come to us on their own (no third-party service): the message,
 * the top of the stack, the page and the browser. The same error is grouped on the server and counted.
 * At most five reports per page load; nothing personal is sent.
 */
import { FIREBASE } from "./store/db";

export interface ClientError { id: string; message: string; stack: string; path: string; ua: string; count: number; firstAt: string; lastAt: string; release: string }

const LOCAL = "worfix.clientErrors";
const RELEASE = process.env.NEXT_PUBLIC_RELEASE ?? "dev";

/** A short stable id for "the same error": the message and the first line of the stack. */
export function fingerprint(message: string, stack: string) {
  const s = `${message}|${(stack.split("\n").find((l) => l.includes("at ") || l.includes("@")) ?? "").replace(/:\d+:\d+\)?$/, "")}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36);
}

/** Demo mode keeps the reports in this browser, so the admin list works there too. */
export function localErrors(): ClientError[] {
  try { return JSON.parse(localStorage.getItem(LOCAL) ?? "[]") as ClientError[]; } catch { return []; }
}

export function initErrorReporting(): () => void {
  let sent = 0;
  const seen = new Set<string>();
  const report = (message: string, stack: string) => {
    if (!message || sent >= 5) return;
    // noise from browser extensions and cancelled loads
    if (/ResizeObserver loop|Script error\.?$|chrome-extension:|moz-extension:|AbortError|Load failed$/.test(message + stack)) return;
    const id = fingerprint(message, stack);
    if (seen.has(id)) return;
    seen.add(id);
    sent += 1;
    const body = { id, message: message.slice(0, 300), stack: stack.slice(0, 1500), path: location.pathname.slice(0, 120), ua: navigator.userAgent.slice(0, 180), release: RELEASE };
    if (!FIREBASE) {
      const now = new Date().toISOString();
      const list = localErrors();
      const old = list.find((x) => x.id === id);
      if (old) { old.count += 1; old.lastAt = now; } else list.unshift({ ...body, count: 1, firstAt: now, lastAt: now });
      try { localStorage.setItem(LOCAL, JSON.stringify(list.slice(0, 50))); } catch { /* full */ }
      return;
    }
    void fetch("/.netlify/functions/client-error", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), keepalive: true }).catch(() => undefined);
  };
  const onError = (e: ErrorEvent) => report(e.message || String(e.error ?? ""), e.error instanceof Error ? e.error.stack ?? "" : `${e.filename}:${e.lineno}:${e.colno}`);
  const onReject = (e: PromiseRejectionEvent) => {
    const r = e.reason as unknown;
    // expected app errors (DomainError: a rule said no) are shown to the person, not bugs
    if (r instanceof Error && (r.name === "DomainError" || /^[a-z]+(\.[a-zA-Z0-9]+)+$/.test(r.message))) return;
    report(r instanceof Error ? r.message : String(r).slice(0, 300), r instanceof Error ? r.stack ?? "" : "");
  };
  window.addEventListener("error", onError);
  window.addEventListener("unhandledrejection", onReject);
  // v14 · proposal 29: slow screens are reported too, grouped by page ("Slow page: LCP 6.2 s"), so a page that is
  // slow for real people on real networks shows up in the same admin list as the errors
  let po: PerformanceObserver | null = null;
  try {
    let lcp = 0;
    po = new PerformanceObserver((list) => { for (const e of list.getEntries()) lcp = Math.max(lcp, e.startTime); });
    po.observe({ type: "largest-contentful-paint", buffered: true });
    let fired = false;
    const done = () => {
      if (fired) return;
      fired = true;
      po?.disconnect();
      const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
      const load = nav ? nav.loadEventEnd - nav.startTime : 0;
      const worst = Math.max(lcp, load);
      if (worst > 5000) report(`Slow page: ${lcp > load ? "LCP" : "load"} ${(worst / 1000).toFixed(1)} s`, `slow@${location.pathname.replace(/\/[0-9a-f-]{8,}/gi, "/:id")}`);
    };
    addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") done(); }, { once: true });
    setTimeout(done, 15_000);
  } catch { /* no PerformanceObserver */ }
  return () => { po?.disconnect(); window.removeEventListener("error", onError); window.removeEventListener("unhandledrejection", onReject); };
}
