"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMe } from "./providers";
import { useErrorText, useI18n } from "@/lib/i18n";
import { homeForRole } from "@/lib/domain/permissions";
import { api } from "@/lib/store/api";
import { FIREBASE } from "@/lib/store/db";

/** The real Google "G" (four colours). */
function G() {
  return (
    <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.4-4.8 7.1l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.4z" />
      <path fill="#FBBC05" d="M10.5 28.7a14.5 14.5 0 0 1 0-9.4l-7.9-6.1a24 24 0 0 0 0 21.6l7.9-6.1z" />
      <path fill="#34A853" d="M24 48c6.5 0 12-2.1 16-5.8l-7.5-5.8c-2.1 1.4-4.8 2.3-8.5 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z" />
    </svg>
  );
}

/** v13: Google sign-in / sign-up. Only on the live site (Firebase); the demo has its own accounts. */
export function GoogleButton({ label, next, onError }: { label: string; next?: string | null; onError: (m: string | null) => void }) {
  const { t, lang } = useI18n();
  const errText = useErrorText();
  const router = useRouter();
  const { reload } = useMe();
  const [busy, setBusy] = useState(false);
  if (!FIREBASE) return null;
  const go = async () => {
    setBusy(true);
    onError(null);
    try {
      const u = await api.loginGoogle(lang);
      reload();
      if (u.role === "volunteer" && !u.onboarded) { router.replace("/app/onboarding"); return; }
      router.replace(next && next.startsWith("/") && !next.startsWith("//") ? next : homeForRole(u.role));
    } catch (e) {
      onError(errText(e));
    } finally { setBusy(false); }
  };
  return (
    <div className="stack g12">
      <button type="button" className="btn btn-secondary btn-lg google-btn" onClick={() => void go()} disabled={busy} aria-busy={busy || undefined}>
        <G /><span>{label}</span>
      </button>
      <div className="or-line" role="separator"><span>{t("auth.or")}</span></div>
    </div>
  );
}
