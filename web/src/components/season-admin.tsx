"use client";
import { useEffect, useState } from "react";
import { useErrorText, useI18n } from "@/lib/i18n";
import { SEASON_DEFAULT, SEASON_KEY, type SeasonConfig } from "@/lib/season/winter";
import { loadSeasonConfig, saveSeasonConfig } from "@/lib/store/site-config";
import { Button, Segmented, TextInput, useToast } from "./ui";

/** v14 · proposal 18: admins switch the festive look without a code change: by dates, always on, or off. */
export function SeasonAdmin() {
  const { t } = useI18n();
  const toast = useToast();
  const errText = useErrorText();
  const [cfg, setCfg] = useState<SeasonConfig | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { void loadSeasonConfig().then((c) => setCfg(c ?? SEASON_DEFAULT)); }, []);
  if (!cfg) return null;
  const md = /^\d\d-\d\d$/;
  return (
    <div className="stack g12">
      <Segmented value={cfg.mode} onChange={(mode) => setCfg({ ...cfg, mode: mode as SeasonConfig["mode"] })}
        items={[{ value: "auto", label: t("sa.auto") }, { value: "on", label: t("sa.on") }, { value: "off", label: t("sa.off") }]} />
      {cfg.mode === "auto" && (
        <div className="grid cols-2">
          <TextInput label={t("sa.from")} value={cfg.from} onChange={(e) => setCfg({ ...cfg, from: e.target.value })} placeholder="11-20" error={md.test(cfg.from) ? undefined : t("sa.format")} />
          <TextInput label={t("sa.to")} value={cfg.to} onChange={(e) => setCfg({ ...cfg, to: e.target.value })} placeholder="01-02" error={md.test(cfg.to) ? undefined : t("sa.format")} />
        </div>
      )}
      <Button variant="primary" loading={busy} disabled={!md.test(cfg.from) || !md.test(cfg.to)} onClick={async () => {
        setBusy(true);
        try {
          const clean = { mode: cfg.mode, from: cfg.from, to: cfg.to };
          await saveSeasonConfig(clean);
          localStorage.setItem(SEASON_KEY, JSON.stringify(clean));
          toast(t("sa.saved"));
          setTimeout(() => location.reload(), 600);
        } catch (e) { toast(errText(e), "error"); } finally { setBusy(false); }
      }}>{t("a.save")}</Button>
    </div>
  );
}
