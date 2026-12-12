"use client";
import { useEffect, useState } from "react";
import { Icon } from "@/components/icons";
import { useInstall } from "@/components/pwa";
import { useI18n } from "@/lib/i18n";
import { APK_URL } from "@/lib/downloads";

type Os = "android" | "ios" | "other";

export default function DownloadPage() {
  const { t } = useI18n();
  const { state, install } = useInstall();
  const [os, setOs] = useState<Os>("other");
  useEffect(() => { const ua = navigator.userAgent; setOs(/android/i.test(ua) ? "android" : /iphone|ipad|ipod/i.test(ua) ? "ios" : "other"); }, []);

  const android = (
    <section className="card stack g12 dl-card" data-first={os === "android"}>
      <div className="row g12"><span className="dl-ico"><Icon name="download" size={22} /></span><div><h2 className="h3">{t("dl.android")}</h2><p className="muted t-small">{t("dl.androidSub")}</p></div></div>
      <a className="btn btn-primary btn-lg" href={APK_URL} download><Icon name="download" size={18} />{t("dl.apk")}</a>
      <ol className="dl-steps t-small">
        <li>{t("dl.a1")}</li><li>{t("dl.a2")}</li><li>{t("dl.a3")}</li>
      </ol>
    </section>
  );
  const ios = (
    <section className="card stack g12 dl-card" data-first={os === "ios"}>
      <div className="row g12"><span className="dl-ico"><Icon name="smartphone" size={22} /></span><div><h2 className="h3">{t("dl.ios")}</h2><p className="muted t-small">{t("dl.iosSub")}</p></div></div>
      {state === "ready" ? <button className="btn btn-primary btn-lg" onClick={() => void install()}><Icon name="download" size={18} />{t("dl.add")}</button> : null}
      <ol className="dl-steps t-small">
        <li>{t("dl.i1")}</li><li>{t("dl.i2")}</li><li>{t("dl.i3")}</li>
      </ol>
    </section>
  );
  return (
    <div className="container stack g20" style={{ paddingTop: 32, paddingBottom: 56, maxWidth: 760 }}>
      <div className="stack g8">
        <h1 className="h1">{t("dl.title")}</h1>
        <p className="muted">{t("dl.sub")}</p>
      </div>
      <div className="stack g16">{os === "ios" ? <>{ios}{android}</> : <>{android}{ios}</>}</div>
      <p className="muted t-small">{t("dl.note")}</p>
    </div>
  );
}
