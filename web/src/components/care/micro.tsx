"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { careApi } from "@/lib/care/client";
import { MICRO } from "@/lib/care/micro";
import { MICRO_REWARD } from "@/lib/domain/rewards";
import { useErrorText, useI18n } from "@/lib/i18n";
import { useApi } from "@/lib/store/hooks";
import { getPosition } from "@/lib/store/media";
import { Hog, type HogPose } from "../hog";
import { Icon } from "../icons";
import { Button, Dialog, Notice } from "../ui";

/** Five-minute jobs: always something to do, even on a day without missions nearby. */
export function MicroStrip() {
  const { t, lang } = useI18n();
  const router = useRouter();
  const errText = useErrorText();
  const q = useApi(() => careApi.microToday());
  const [sel, setSel] = useState<(typeof MICRO)[number] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const i = { uz: 0, ru: 1, en: 2 }[lang];
  const mine = (id: string) => q.data?.items.find((x) => x.kind === id);
  const start = async () => {
    if (!sel) return;
    setBusy(true); setError(null);
    try { const p = await getPosition(); router.push(`/app/missions/${await careApi.startMicro(sel.id, p, lang)}`); } catch (e) { setError(errText(e)); setBusy(false); }
  };
  return (
    <section className="stack g12">
      <div className="section-title" style={{ marginBottom: 0 }}><h2 className="t-h2">{t("mic.title")}</h2>{q.data && <span className="t-small secondary">{t("mic.left", { n: q.data.left })}</span>}</div>
      <div className="mic-strip">
        {MICRO.map((m) => {
          const x = mine(m.id);
          const body = <><span className="mic-t">{m.title[i]}</span><span className="mic-r">{x ? (x.sent ? <><Icon name="check" size={14} />{t("mic.sent")}</> : t("mic.go")) : `+${MICRO_REWARD.xp} XP`}</span><Hog pose={m.pose as HogPose} /></>;
          return x ? <Link key={m.id} href={`/app/missions/${x.id}`} className={`mic mic-${m.tone}`} data-on>{body}</Link> : <button key={m.id} type="button" className={`mic mic-${m.tone}`} onClick={() => { setError(null); setSel(m); }}>{body}</button>;
        })}
      </div>
      {sel && (
        <Dialog open onClose={() => setSel(null)} title={t("mic.title")} footer={<><Button variant="ghost" onClick={() => setSel(null)}>{t("a.cancel")}</Button><Button variant="primary" loading={busy} disabled={q.data?.left === 0} onClick={start}>{t("mic.start")}</Button></>}>
          <div className="stack g16">
            <div className={`mic-top mic-${sel.tone}`}><Hog pose={sel.pose as HogPose} /></div>
            <h3 className="t-h2">{sel.title[i]}</h3>
            <p className="secondary">{sel.body[i]}</p>
            <p className="t-small row g8" style={{ alignItems: "flex-start" }}><Icon name="shield" size={16} style={{ marginTop: 2, flex: "none" }} />{sel.safety[i]}</p>
            <p className="t-small secondary">{t("mic.rule", { xp: MICRO_REWARD.xp, coins: MICRO_REWARD.coins, n: MICRO_REWARD.perDay })}</p>
            {q.data?.left === 0 && <Notice tone="info">{t("cr.e.microLimit")}</Notice>}
            {error && <Notice tone="bad">{error}</Notice>}
          </div>
        </Dialog>
      )}
    </section>
  );
}

/** The two standing places where a small effort counts. */
export function CareCards() {
  const { t } = useI18n();
  const due = useApi(() => careApi.treesDue()).data?.due ?? 0;
  return (
    <div className="cr-duo">
      <Link href="/app/issues" className="cr-tile cr-coral"><span className="stack g4"><strong>{t("iss.cardTitle")}</strong><span className="t-small">{t("iss.cardBody")}</span></span><Hog pose="loud" /></Link>
      <Link href="/app/trees" className="cr-tile cr-lime"><span className="stack g4"><strong>{t("tr2.cardTitle")}</strong><span className="t-small">{due ? t("tr2.cardDue", { n: due }) : t("tr2.cardBody")}</span></span><Hog pose="inspect" /></Link>
    </div>
  );
}
