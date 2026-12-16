"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useMe } from "./providers";
import { useErrorText, useI18n } from "@/lib/i18n";
import { homeForRole } from "@/lib/domain/permissions";
import { api, type SelfUser } from "@/lib/store/api";
import { FIREBASE } from "@/lib/store/db";

/** The real Google "G" (four colours). */
export function GoogleG() {
  return (
    <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.4-4.8 7.1l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.4z" />
      <path fill="#FBBC05" d="M10.5 28.7a14.5 14.5 0 0 1 0-9.4l-7.9-6.1a24 24 0 0 0 0 21.6l7.9-6.1z" />
      <path fill="#34A853" d="M24 48c6.5 0 12-2.1 16-5.8l-7.5-5.8c-2.1 1.4-4.8 2.3-8.5 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z" />
    </svg>
  );
}

/** The Telegram paper plane. */
export function TelegramMark() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="currentColor" d="M21.9 4.6 18.6 20c-.2 1.1-.9 1.4-1.8.9l-5-3.7-2.4 2.3c-.3.3-.5.5-1 .5l.4-5.1 9.3-8.4c.4-.4-.1-.6-.6-.2L6 13.5l-4.9-1.5c-1.1-.3-1.1-1.1.2-1.6l19.2-7.4c.9-.3 1.7.2 1.4 1.6Z" />
    </svg>
  );
}

/** Where a signed-in person goes next. */
export function useAfterSignIn(next?: string | null) {
  const router = useRouter();
  const { reload } = useMe();
  return (u: SelfUser) => {
    reload();
    if (u.role === "volunteer" && !u.onboarded) { router.replace("/app/onboarding"); return; }
    router.replace(next && next.startsWith("/") && !next.startsWith("//") ? next : homeForRole(u.role));
  };
}

/** The Telegram login page (oauth.telegram.org) for this site; it comes back to /auth/telegram. */
function telegramUrl(botId: number, next?: string | null) {
  const origin = window.location.origin;
  const back = new URL("/auth/telegram", origin);
  if (next && next.startsWith("/") && !next.startsWith("//")) back.searchParams.set("next", next);
  const q = new URLSearchParams({ bot_id: String(botId), origin, request_access: "write", return_to: back.toString(), embed: "0" });
  return `https://oauth.telegram.org/auth?${q}`;
}

/** v16: the two one-tap ways in, Telegram first (like Mutolaa). Sign-in and sign-up are the same button. */
export function SignInButtons({ next, onError }: { next?: string | null; onError: (m: string | null) => void }) {
  const { t, lang } = useI18n();
  const errText = useErrorText();
  const after = useAfterSignIn(next);
  const [busy, setBusy] = useState<"tg" | "g" | null>(null);
  const [botId, setBotId] = useState<number | null | undefined>(undefined);
  const [oidc, setOidc] = useState(false);
  useEffect(() => {
    if (!FIREBASE) { setBotId(null); return; }
    fetch("/.netlify/functions/telegram-config").then((r) => (r.ok ? r.json() : null))
      .then((j: { botId?: number; oidc?: boolean } | null) => { setBotId(j?.botId ?? null); setOidc(Boolean(j?.oidc)); }).catch(() => setBotId(null));
  }, []);
  const tg = () => {
    onError(null);
    if (!FIREBASE) { onError(t("e.tgDemo")); return; }
    // v17: the new Telegram login (like Mutolaa): Telegram asks to confirm in the app, the site gets name, photo, phone
    if (oidc) {
      setBusy("tg");
      const q = new URLSearchParams({ lang });
      if (next && next.startsWith("/") && !next.startsWith("//")) q.set("next", next);
      window.location.href = `/.netlify/functions/telegram-start?${q}`;
      return;
    }
    if (!botId) { onError(t("e.tgOff")); return; }
    setBusy("tg");
    window.location.href = telegramUrl(botId, next);
  };
  const google = async () => {
    onError(null);
    if (!FIREBASE) { onError(t("e.googleDemo")); return; }
    setBusy("g");
    try { after(await api.loginGoogle(lang)); } catch (e) { onError(errText(e)); } finally { setBusy(null); }
  };
  return (
    <div className="stack g12">
      <button type="button" className="sso sso-tg" onClick={tg} disabled={busy !== null} aria-busy={busy === "tg" || undefined}>
        <TelegramMark /><span>{t("in.telegram")}</span>
      </button>
      {busy === "tg" && <p className="t-small secondary" style={{ textAlign: "center", margin: 0 }}>{t("in.tgHint")}</p>}
      <button type="button" className="sso sso-g" onClick={() => void google()} disabled={busy !== null} aria-busy={busy === "g" || undefined}>
        <GoogleG /><span>{t("in.google")}</span>
      </button>
    </div>
  );
}
