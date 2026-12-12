"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useI18n } from "@/lib/i18n";
import { haptic, isNative, plugin, type WorfixNativePlugin } from "@/lib/native";
import { Icon } from "./icons";
import { useToast } from "./ui";

export const APP_ICONS = ["default", "night", "light", "sun", "sky"] as const;

/** v14: pick the phone's home-screen icon. In the app it changes the launcher icon; on the web it shows the choice and the way to the app. */
export function AppIconPicker() {
  const { t } = useI18n();
  const toast = useToast();
  const native = isNative();
  const [current, setCurrent] = useState<string | null>(native ? null : "default");
  const [supported, setSupported] = useState(!native ? false : true);
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => {
    if (!native) return;
    void plugin<WorfixNativePlugin>("WorfixNative").then((w) => w.getAppIcon())
      .then((r) => { setCurrent(r.name); setSupported(r.supported); })
      .catch(() => { setSupported(false); setCurrent("default"); });
  }, [native]);
  if (current === null) return null;
  const pick = async (name: string) => {
    if (!native || !supported || name === current) return;
    setBusy(name);
    try {
      const w = await plugin<WorfixNativePlugin>("WorfixNative");
      await w.setAppIcon({ name });
      setCurrent(name);
      haptic("success");
      toast(t("ic.done"));
    } catch { toast(t("ic.failed"), "error"); } finally { setBusy(null); }
  };
  return (
    <div className="stack g12">
      <div className="icon14-grid" role="radiogroup" aria-label={t("ic.title")}>
        {APP_ICONS.map((n) => (
          <button key={n} type="button" role="radio" aria-checked={current === n} className="icon14" data-on={current === n || undefined}
            disabled={!native || !supported || busy !== null} onClick={() => void pick(n)}>
            <img src={`/icons/variants/${n}.png`} alt="" width={64} height={64} />
            <span className="t-small">{t(`ic.${n}`)}</span>
            {current === n && native && <span className="icon14-check"><Icon name="check" size={14} /></span>}
          </button>
        ))}
      </div>
      {!native ? <p className="t-small secondary">{t("ic.web")} <Link href="/download" className="link">{t("dl.nav")}</Link></p>
        : !supported ? <p className="t-small secondary">{t("ic.update")}</p>
        : <p className="t-small muted">{t("ic.hint")}</p>}
    </div>
  );
}
