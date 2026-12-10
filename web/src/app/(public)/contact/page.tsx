"use client";
import { useState } from "react";
import { Button, Notice, TextArea, TextInput } from "@/components/ui";
import { useErrorText, useI18n } from "@/lib/i18n";

import { SUPPORT_EMAIL } from "@/lib/contact";
const TEAM_EMAIL = SUPPORT_EMAIL;

export default function ContactPage() {
  const { t, lang } = useI18n();
  const errText = useErrorText();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [trap, setTrap] = useState(""); // honeypot: a field only bots fill
  const [state, setState] = useState<"form" | "sent" | "fallback">("form");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!name.trim() || !/^\S+@\S+\.\S{2,}$/.test(email.trim()) || message.trim().length < 10) { setError(t("ct.invalid")); return; }
    setBusy(true);
    try {
      const res = await fetch("/.netlify/functions/contact", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ name, email, message, lang, website: trap, page: location.pathname }),
      });
      if (res.ok) setState("sent");
      else if (res.status === 429) setError(errText({ message: "e.tooMany" }));
      else if (res.status === 400) setError(t("ct.invalid"));
      else setState("fallback"); // 501 not set up / 502 / anything else: a plain mail link still works
    } catch { setState("fallback"); } finally { setBusy(false); }
  }

  const mailto = `mailto:${TEAM_EMAIL}?subject=${encodeURIComponent(`WORFIX: ${name || "contact"}`)}&body=${encodeURIComponent(message)}`;

  return (
    <div className="container" style={{ paddingTop: 64, paddingBottom: 64, maxWidth: 560 }}>
      {state === "sent" ? (
        <div className="card pad-lg stack g12">
          <h1 className="t-h1">{t("ct.sentTitle")}</h1>
          <p className="secondary">{t("ct.sentSub")}</p>
        </div>
      ) : (
        <form className="card pad-lg stack g16" noValidate onSubmit={submit}>
          <h1 className="t-h1">{t("ct.title")}</h1>
          <p className="secondary">{t("ct.sub")}</p>
          {error && <Notice tone="bad">{error}</Notice>}
          {state === "fallback" && (
            <Notice tone="warn">{t("ct.fallback")}: <a className="link" href={mailto}>{t("ct.mailLink")}</a></Notice>
          )}
          <TextInput label={t("ct.name")} autoComplete="name" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
          <TextInput label={t("ct.email")} type="email" autoComplete="email" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} />
          <TextArea label={t("ct.message")} rows={6} maxLength={4000} value={message} onChange={(e) => setMessage(e.target.value)} />
          <div aria-hidden="true" style={{ position: "absolute", left: "-9999px", width: 1, height: 1, overflow: "hidden" }}>
            <label>Website<input tabIndex={-1} autoComplete="off" value={trap} onChange={(e) => setTrap(e.target.value)} /></label>
          </div>
          <Button type="submit" variant="primary" size="lg" loading={busy} block>{t("ct.send")}</Button>
        </form>
      )}
    </div>
  );
}
