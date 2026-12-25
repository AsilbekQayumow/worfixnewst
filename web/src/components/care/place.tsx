"use client";
import { useEffect, useState } from "react";
import type { GeoPoint, GpsFix } from "@/lib/domain/types";
import { useErrorText, useI18n } from "@/lib/i18n";
import { getPosition } from "@/lib/store/media";
import { Icon } from "../icons";
import { TileMap } from "../tile-map";
import { Notice } from "../ui";

/** Where you stand now; the pin can be moved. */
export function PlaceField({ value, onChange }: { value: GeoPoint | null; onChange: (p: GeoPoint) => void }) {
  const { t } = useI18n();
  const errText = useErrorText();
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (!value) getPosition().then((p) => onChange({ lat: p.lat, lng: p.lng })).catch((e) => setErr(errText(e))); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (value) return <div className="stack g8"><TileMap height={190} animateRoute={false} markers={[{ ...value, kind: "target" }]} onPick={onChange} label={t("cr.where")} /><span className="t-small muted">{t("cr.pinHint")}</span></div>;
  return err ? <Notice tone="warn">{err}</Notice> : <span className="t-small muted row g8"><Icon name="crosshair" size={14} />{t("sg.locating")}</span>;
}
/** The person's position for sorting by distance; null until (or unless) it is known. */
export function useNear() {
  const [near, setNear] = useState<GpsFix | null>(null);
  useEffect(() => { getPosition(8000).then(setNear).catch(() => undefined); }, []);
  return near;
}
