"use client";
import { useEffect, useState } from "react";
import { useI18n } from "@/lib/i18n";

/**
 * v13: the screen you see while the app signs you in and loads. Brand ink with a lime glow, the globe breathing
 * inside an orbiting lime ring, a light sweep across the mark, and soft leaves rising. Pure CSS (no JS timers), calm under "reduce motion".
 */
export function BootSplash() {
  const { t } = useI18n();
  const [slow, setSlow] = useState(false);
  useEffect(() => { const id = window.setTimeout(() => setSlow(true), 7000); return () => window.clearTimeout(id); }, []);
  return (
    <div className="boot" role="status" aria-label="WORFIX" aria-busy>
      <div className="boot-leaves" aria-hidden>
        {Array.from({ length: 9 }, (_, i) => <i key={i} style={{ ["--i" as string]: i }} />)}
      </div>
      <div className="boot-core">
        <span className="boot-ring" aria-hidden />
        <span className="boot-ring boot-ring2" aria-hidden />
        <div className="boot-mark">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/worfix-logo.svg" alt="" width={132} height={132} draggable={false} />
        </div>
      </div>
      <div className="boot-word" aria-hidden>WORFIX</div>
      <div className="boot-bar" aria-hidden><span /></div>
      {slow && <button type="button" className="btn btn-ghost btn-sm" style={{ marginTop: 20, color: "#fff", borderColor: "rgba(255,255,255,.5)" }} onClick={() => location.reload()}>{t("st.retry")}</button>}
    </div>
  );
}
