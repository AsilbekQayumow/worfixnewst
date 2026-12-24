"use client";
import { useState } from "react";
import { PageHead } from "@/components/shell";
import { Icon } from "@/components/icons";
import { Button, Empty, Skeleton, useToast } from "@/components/ui";
import { WavingFlag } from "@/components/waving-flag";
import { PixelFlagArt, PixelFlagEditor } from "@/components/pixel-flag";
import { Dialog } from "@/components/ui";
import { useMe } from "@/components/providers";
import { useErrorText, useI18n } from "@/lib/i18n";
import { api } from "@/lib/store/api";
import { useApi } from "@/lib/store/hooks";
import { buzz } from "@/lib/fx";
import { ReportButton } from "@/components/v6-bits";

/** v10: every raised flag, with this week's likes. The week's favourite also goes on the home page. */
export default function FlagsPage() {
  const { t } = useI18n();
  const toast = useToast();
  const errText = useErrorText();
  const { me } = useMe();
  const q = useApi(() => api.flagGallery());
  const map = useApi(() => api.territoryMap());
  const [busy, setBusy] = useState<string | null>(null);
  const [edit, setEdit] = useState(false);
  const list = q.data ?? [];
  const top = list.find((f) => f.likes > 0) ?? null;
  const like = async (id: string, on: boolean) => {
    setBusy(id);
    try { await api.likeFlag(id, on); buzz(10); } catch (e) { toast(errText(e), "error"); } finally { setBusy(null); }
  };
  const g = map.data?.me.group;
  return (
    <div className="stack g24 enter">
      <PageHead title={t("pf.galleryTitle")} sub={t("pf.galleryLead")} actions={<Button variant="primary" icon="flag" onClick={() => setEdit(true)}>{t("pf.title")}</Button>} />
      {!q.data ? <Skeleton rows={3} height={120} /> : list.length === 0 ? <Empty icon="flag" title={t("pf.empty")} /> : (
        <>
          {top && (
            <section className="flagx-top">
              <span className="flagx-badge"><Icon name="trophy" size={14} />{t("pf.week")}</span>
              <WavingFlag data={top.data} pole className="wflag-l" />
              <div className="stack g4">
                <strong className="t-h3">{top.name}</strong>
                <span className="t-small secondary">{t("pf.likes", { n: top.likes })}</span>
              </div>
            </section>
          )}
          <ul className="flagx-grid">
            {list.map((f) => (
              <li key={f.id} className="flagx-card" data-mine={f.mine || undefined}>
                <PixelFlagArt data={f.data} cell={4} className="flagx-art" />
                <div className="flagx-meta">
                  <span className="stack" style={{ minWidth: 0 }}>
                    <strong className="truncate">{f.name}</strong>
                    <span className="t-meta">{f.kind === "group" ? t("pf.group") : f.mine ? t("pf.mine") : ""}</span>
                  </span>
                  <span className="flagx-acts">
                    {/* v11: a flag that should not fly can be reported; an admin decides */}
                    {!f.mine && <ReportButton type="flag" id={f.id} small className="flagx-report" />}
                    <button type="button" className="flagx-like" aria-pressed={f.liked} disabled={f.mine || busy === f.id} onClick={() => void like(f.id, !f.liked)} aria-label={t("pf.like")}>
                      <Icon name="heart" size={16} /><span className="num">{f.likes}</span>
                    </button>
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      <Dialog open={edit} onClose={() => setEdit(false)} title={t("pf.title")}>
        {edit && me && <PixelFlagEditor mine={map.data?.myFlag ?? me.look?.pixel ?? null} group={g ? { id: g.id, name: g.name, flag: map.data?.groupFlag ?? null, leader: Boolean(map.data?.leader) } : null} hasArea={(map.data?.me.areaM2 ?? 0) > 0} onDone={() => setEdit(false)} />}
      </Dialog>
    </div>
  );
}
