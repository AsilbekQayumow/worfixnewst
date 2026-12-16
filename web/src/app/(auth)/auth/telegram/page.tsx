"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { useAfterSignIn } from "@/components/sign-in";
import { Notice } from "@/components/ui";
import { useErrorText, useI18n } from "@/lib/i18n";
import { api } from "@/lib/store/api";

/** The data oauth.telegram.org sends back: "#tgAuthResult=<base64 JSON>" (or ?id=…&hash=… from the widget). */
function readTelegram(params: URLSearchParams): Record<string, string | number> | null {
  const h = typeof window !== "undefined" ? window.location.hash : "";
  const m = /tgAuthResult=([^&]+)/.exec(h);
  if (m) {
    try {
      const b = m[1].replace(/-/g, "+").replace(/_/g, "/");
      const raw = decodeURIComponent(escape(atob(b + "===".slice((b.length + 3) % 4))));
      const o = JSON.parse(raw) as Record<string, string | number>;
      return o && o.hash ? o : null;
    } catch { return null; }
  }
  if (params.get("id") && params.get("hash")) {
    const o: Record<string, string | number> = {};
    for (const k of ["id", "first_name", "last_name", "username", "photo_url", "auth_date", "hash"]) { const v = params.get(k); if (v !== null) o[k] = v; }
    return o;
  }
  return null;
}

function TelegramReturn() {
  const { t, lang } = useI18n();
  const errText = useErrorText();
  const params = useSearchParams();
  const after = useAfterSignIn(params.get("next"));
  const [error, setError] = useState<string | null>(null);
  const once = useRef(false);
  useEffect(() => {
    if (once.current) return;
    once.current = true;
    const data = readTelegram(params);
    if (!data) { setError(t("e.tgFailed")); return; }
    history.replaceState(null, "", window.location.pathname + window.location.search);
    api.loginTelegram(data, lang).then(after).catch((e) => setError(errText(e)));
  }, [params, lang, t, errText, after]);
  return (
    <div className="signin stack g24" style={{ textAlign: "center" }}>
      <div className="signin-head">
        <img src="/worfix-logo.svg" alt="" width={112} height={60} className="signin-mark" />
      </div>
      {error ? (
        <>
          <Notice tone="bad">{error}</Notice>
          <Link href="/login" className="btn btn-secondary btn-lg">{t("in.tgBack")}</Link>
        </>
      ) : (
        <div className="stack g12" style={{ alignItems: "center" }}><span className="spinner spinner-lg" aria-hidden /><p className="secondary">{t("in.tgWait")}</p></div>
      )}
    </div>
  );
}

export default function TelegramReturnPage() {
  return <Suspense fallback={null}><TelegramReturn /></Suspense>;
}
