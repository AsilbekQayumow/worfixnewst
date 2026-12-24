"use client";
import { useEffect, useState } from "react";
import { useI18n } from "@/lib/i18n";
import { WfMark } from "./brand";

/** The screen you see while the app signs you in and loads: the mark and a thin progress line. */
export function BootSplash() {
  const { t } = useI18n();
  const [slow, setSlow] = useState(false);
  useEffect(() => { const id = window.setTimeout(() => setSlow(true), 7000); return () => window.clearTimeout(id); }, []);
  return (
    <div className="boot" role="status" aria-label="WORFIX" aria-busy>
      <div className="boot-mark"><WfMark height={72} /></div>
      <div className="boot-bar" aria-hidden><span /></div>
      {slow && <button type="button" className="btn btn-ghost btn-sm" style={{ marginTop: 20 }} onClick={() => location.reload()}>{t("st.retry")}</button>}
    </div>
  );
}
