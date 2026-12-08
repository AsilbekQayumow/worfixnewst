"use client";
/**
 * v12: a walk finished with no internet is kept on the phone and sent by itself once the connection is back
 * (or the next time the app opens). The person is told what happened; nothing to press again.
 */
import { useEffect, useRef } from "react";
import { useToast } from "@/components/ui";
import { useFmt, useI18n } from "@/lib/i18n";
import { api } from "@/lib/store/api";
import type { TracePoint } from "@/lib/domain/territory";
import type { MotionSample } from "@/lib/domain/fairplay";

const KEY = "worfix.pendingWalk";
export interface PendingWalk { trace: TracePoint[]; opts: { forceClose?: boolean; steps?: number | null; mock?: boolean; source?: "app" | "web"; motion?: MotionSample | null }; at: number }

export function savePendingWalk(w: PendingWalk) {
  try { localStorage.setItem(KEY, JSON.stringify(w)); } catch { /* storage full or private mode */ }
  window.dispatchEvent(new Event("worfix:pending-walk"));
}
export function hasPendingWalk() {
  try { return Boolean(localStorage.getItem(KEY)); } catch { return false; }
}
const read = (): PendingWalk | null => { try { const v = localStorage.getItem(KEY); return v ? (JSON.parse(v) as PendingWalk) : null; } catch { return null; } };
const drop = () => { try { localStorage.removeItem(KEY); } catch { /* ignore */ } };
export const isOfflineError = (e: unknown) => e instanceof Error && e.message === "tm.e.offline";

export function PendingWalkSender() {
  const { t } = useI18n();
  const f = useFmt();
  const toast = useToast();
  const busy = useRef(false);
  useEffect(() => {
    const send = async () => {
      if (busy.current || !navigator.onLine) return;
      const w = read();
      if (!w) return;
      // older than two days: the server would refuse it as a replay
      if (Date.now() - w.at > 47 * 3_600_000) { drop(); return; }
      busy.current = true;
      try {
        const r = await api.captureTerritory(w.trace, w.opts);
        drop();
        if (r.ok) toast(t("pw.sent", { area: f.area(r.gainedM2) }));
        else toast(t("pw.notCounted", { why: t(`tm.e.${r.error}`, { d: f.distance(r.toStartM ?? 0) }) }), "error");
        window.dispatchEvent(new Event("worfix:pending-walk"));
      } catch (e) {
        if (!isOfflineError(e)) { drop(); toast(t("pw.failed"), "error"); }
      } finally { busy.current = false; }
    };
    void send();
    window.addEventListener("online", send);
    window.addEventListener("worfix:pending-walk", send);
    const id = window.setInterval(send, 60_000);
    return () => { window.removeEventListener("online", send); window.removeEventListener("worfix:pending-walk", send); window.clearInterval(id); };
  }, [t, f, toast]);
  return null;
}
