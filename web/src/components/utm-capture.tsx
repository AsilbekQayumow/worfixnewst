"use client";
import { useEffect } from "react";

/** v15: a visitor from a channel post carries `?utm_source=telegram&utm_campaign=<post id>`; the id is kept until onboarding. */
export function UtmCapture() {
  useEffect(() => {
    try {
      const p = new URLSearchParams(window.location.search);
      const c = p.get("utm_campaign") ?? "";
      if (p.get("utm_source") === "telegram" && /^[a-z0-9_-]{3,80}$/i.test(c)) localStorage.setItem("worfix.utm", `tg:${c}`);
    } catch { /* private mode */ }
  }, []);
  return null;
}
