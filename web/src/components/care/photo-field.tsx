"use client";
import { useRef, useState } from "react";
import { carePhotoFrom } from "@/lib/care/client";
import { useErrorText, useI18n } from "@/lib/i18n";
import { isNative, nativePhoto } from "@/lib/native";
import { Hog } from "../hog";
import { Icon } from "../icons";

export type CarePic = { full: string; thumb: string };
/** One photo, taken now or picked from the gallery. */
export function PhotoField({ value, onChange, hint }: { value: CarePic | null; onChange: (v: CarePic) => void; hint: string }) {
  const { t } = useI18n();
  const errText = useErrorText();
  const cam = useRef<HTMLInputElement>(null), lib = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const take = async (f: File | null | undefined) => {
    if (!f) return;
    setBusy(true); setError(null);
    try { onChange(await carePhotoFrom(f)); } catch (e) { setError(errText(e)); } finally { setBusy(false); if (cam.current) cam.current.value = ""; if (lib.current) lib.current.value = ""; }
  };
  const snap = async () => {
    if (!isNative()) { cam.current?.click(); return; }
    try { await take(await nativePhoto()); } catch (e) { setError(errText(e)); }
  };
  return (
    <div className="stack g8">
      <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={(e) => void take(e.target.files?.[0])} />
      <input ref={lib} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => void take(e.target.files?.[0])} data-care-photo />
      <button type="button" className="cr-shot" data-has={value ? "" : undefined} onClick={() => void snap()} aria-label={value ? t("cr.photoAgain") : t("cr.photoTake")} disabled={busy}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {value ? <><img src={value.full} alt="" /><span className="btn btn-secondary btn-sm"><Icon name="camera" size={16} />{t("cr.photoAgain")}</span></>
          : <><Hog pose="camera" /><span className="stack g4"><strong>{busy ? t("cr.photoBusy") : t("cr.photoTake")}</strong><span className="t-small secondary">{hint}</span></span></>}
      </button>
      <button type="button" className="link t-small" style={{ alignSelf: "flex-start" }} onClick={() => lib.current?.click()}>{t("cr.photoLib")}</button>
      {error && <span className="error-text" role="alert">{error}</span>}
    </div>
  );
}
