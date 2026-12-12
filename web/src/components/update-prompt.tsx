"use client";
/**
 * Asks before updating: (1) a newer website release is live → "Reload"; (2) inside the Android app, a newer APK is
 * published → "Download". Nothing happens without a tap, and a dismissed prompt stays away for a day.
 */
import { useEffect, useState } from "react";
import { APK_URL } from "@/lib/downloads";
import { appPlugin, isNative, platform } from "@/lib/native";

const MY_BUILD = process.env.NEXT_PUBLIC_BUILD_ID ?? "dev";
const RELEASE_API = "https://api.github.com/repos/AsilbekQayumow/worfixnewst/releases/tags/app-latest";
const SNOOZE = "worfix.update.snooze";
const snoozed = (k: string) => { try { return Date.now() - Number(localStorage.getItem(`${SNOOZE}.${k}`) ?? 0) < 864e5; } catch { return false; } };
const snooze = (k: string) => { try { localStorage.setItem(`${SNOOZE}.${k}`, String(Date.now())); } catch { /* private mode */ } };

type Kind = "web" | "apk";

export function UpdatePrompt() {
  // Mounted above the i18n provider: read the language the page already carries.
  const [lang, setLang] = useState("uz");
  useEffect(() => { setLang((document.documentElement.lang || "uz").slice(0, 2)); }, [kind]);
  const tr = (uz: string, ru: string, en: string) => (lang === "ru" ? ru : lang === "en" ? en : uz);
  const [kind, setKind] = useState<Kind | null>(null);

  useEffect(() => {
    let alive = true;
    const checkWeb = async () => {
      if (MY_BUILD === "dev" || snoozed("web")) return;
      try {
        const r = await fetch(`/version.json?t=${Date.now()}`, { cache: "no-store" });
        const v = (await r.json()) as { id?: string };
        if (alive && v.id && v.id !== MY_BUILD) setKind((k) => k ?? "web");
      } catch { /* offline */ }
    };
    const checkApk = async () => {
      if (!isNative() || platform() !== "android" || snoozed("apk")) return;
      try {
        const info = await (await appPlugin()).getInfo();
        const installed = Number(info.build);
        const rel = (await (await fetch(RELEASE_API, { cache: "no-store" })).json()) as { body?: string };
        const latest = Number(/build\s+(\d+)/i.exec(rel.body ?? "")?.[1]);
        if (alive && Number.isFinite(installed) && latest > installed) setKind("apk");
      } catch { /* not available */ }
    };
    const run = () => { void checkWeb(); void checkApk(); };
    const first = window.setTimeout(run, 8000);
    const every = window.setInterval(run, 10 * 60 * 1000);
    const vis = () => { if (document.visibilityState === "visible") run(); };
    document.addEventListener("visibilitychange", vis);
    return () => { alive = false; window.clearTimeout(first); window.clearInterval(every); document.removeEventListener("visibilitychange", vis); };
  }, []);

  if (!kind) return null;
  const apk = kind === "apk";
  return (
    <div role="status" className="card pad row g12" style={{ position: "fixed", left: 12, right: 12, bottom: "calc(var(--tabbar, 64px) + 12px)", zIndex: 60, maxWidth: 440, margin: "0 auto", boxShadow: "var(--shadow-lg, 0 12px 32px rgba(0,0,0,.18))" }}>
      <span className="stack grow" style={{ minWidth: 0 }}>
        <strong style={{ fontSize: 14 }}>{apk ? tr("Ilovaning yangi versiyasi bor", "Доступна новая версия приложения", "A new app version is available") : tr("Yangi versiya tayyor", "Доступна новая версия", "A new version is ready")}</strong>
        <span className="t-small secondary">{apk ? tr("Yuklab olib o‘rnating.", "Скачайте и установите.", "Download and install it.") : tr("Yangilash uchun sahifani qayta yuklang.", "Перезагрузите страницу, чтобы обновить.", "Reload to update.")}</span>
      </span>
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => { snooze(apk ? "apk" : "web"); setKind(null); }}>{tr("Keyinroq", "Позже", "Later")}</button>
      <button type="button" className="btn btn-primary btn-sm" onClick={() => { if (apk) { window.location.href = APK_URL; setKind(null); } else window.location.reload(); }}>{apk ? tr("Yuklab olish", "Скачать", "Download") : tr("Yangilash", "Обновить", "Update")}</button>
    </div>
  );
}
