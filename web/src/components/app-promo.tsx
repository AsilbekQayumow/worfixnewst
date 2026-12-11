"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Dialog } from "./ui";
import { Icon } from "./icons";
import { useInstall } from "./pwa";
import { isNative } from "@/lib/native";
import { useI18n } from "@/lib/i18n";
import { APK_URL, DOWNLOAD_PATH, PROMO_KEY } from "@/lib/downloads";

/** v13: right after the very first sign-up, once: "get WORFIX on your phone". Never inside the app itself. */
export function AppPromo() {
  const { t } = useI18n();
  const { state, install } = useInstall();
  const [open, setOpen] = useState(false);
  const [os, setOs] = useState<"android" | "ios" | "other">("other");
  useEffect(() => {
    try {
      if (localStorage.getItem(PROMO_KEY) !== "pending" || isNative() || state === "installed") return;
      const ua = navigator.userAgent;
      setOs(/android/i.test(ua) ? "android" : /iphone|ipad|ipod/i.test(ua) ? "ios" : "other");
      const id = window.setTimeout(() => setOpen(true), 900);
      return () => window.clearTimeout(id);
    } catch { /* private mode */ }
  }, [state]);
  const close = () => { try { localStorage.setItem(PROMO_KEY, "done"); } catch { /* ignore */ } setOpen(false); };
  return (
    <Dialog open={open} onClose={close} title={t("dl.promoTitle")}>
      <div className="stack g12 center">
        <p className="muted">{t("dl.promoText")}</p>
        {os === "android" && <a className="btn btn-primary btn-lg" href={APK_URL} download onClick={close}><Icon name="download" size={18} />{t("dl.apk")}</a>}
        {os === "ios" && state === "ready" && <button className="btn btn-primary btn-lg" onClick={() => { void install(); close(); }}><Icon name="download" size={18} />{t("dl.add")}</button>}
        <Link className={os === "other" || (os === "ios" && state !== "ready") ? "btn btn-primary btn-lg" : "btn btn-secondary"} href={DOWNLOAD_PATH} onClick={close}>{os === "other" ? t("dl.promoOther") : t("dl.promoAll")}</Link>
        <button className="btn btn-ghost" onClick={close}>{t("dl.later")}</button>
      </div>
    </Dialog>
  );
}
