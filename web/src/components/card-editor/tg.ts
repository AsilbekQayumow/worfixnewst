"use client";
import { useEffect, useState } from "react";

interface WebApp { initData: string; ready(): void; expand(): void; setHeaderColor?(c: string): void; setBackgroundColor?(c: string): void; disableVerticalSwipes?(): void; close(): void; showConfirm?(m: string, cb: (ok: boolean) => void): void; HapticFeedback?: { notificationOccurred(t: string): void } }
const wa = () => (typeof window === "undefined" ? undefined : (window as unknown as { Telegram?: { WebApp?: WebApp } }).Telegram?.WebApp);

/** The Telegram Mini App bridge. `initData` is empty outside Telegram (the editor still works, saving and posting do not). */
export function useTelegram() {
  const [initData, setInit] = useState("");
  useEffect(() => {
    let tries = 0;
    const t = setInterval(() => {
      const app = wa();
      if (app) { clearInterval(t); try { app.ready(); app.expand(); app.disableVerticalSwipes?.(); app.setHeaderColor?.("#0f172a"); app.setBackgroundColor?.("#0f172a"); } catch { /* old client */ } setInit(app.initData || ""); }
      else if (++tries > 40) clearInterval(t);
    }, 100);
    return () => clearInterval(t);
  }, []);
  return { initData, inTelegram: Boolean(initData) };
}
export const confirmAsk = (msg: string): Promise<boolean> => new Promise((res) => { const a = wa(); if (a?.showConfirm) a.showConfirm(msg, res); else res(window.confirm(msg)); });
export const buzz = (kind: "success" | "error" | "warning") => { try { wa()?.HapticFeedback?.notificationOccurred(kind); } catch { /* ignore */ } };

export async function callCards<T = Record<string, unknown>>(initData: string, body: Record<string, unknown>): Promise<T & { error?: string }> {
  try {
    const r = await fetch("/.netlify/functions/channel-cards", { method: "POST", headers: { "content-type": "application/json", "x-tg-init-data": initData }, body: JSON.stringify(body) });
    return (await r.json().catch(() => ({ error: "Javob o‘qilmadi" }))) as T & { error?: string };
  } catch { return { error: "Tarmoq xatosi. Internetni tekshiring." } as T & { error?: string }; }
}
