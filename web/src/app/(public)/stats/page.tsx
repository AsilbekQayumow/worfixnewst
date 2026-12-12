"use client";
import { Icon } from "@/components/icons";
import { Skeleton } from "@/components/ui";
import { impactText } from "@/lib/domain/impact";
import { provinceLabel } from "@/lib/game/places";
import { useFmt, useI18n } from "@/lib/i18n";
import { api14 } from "@/lib/store/api14";
import { useApi } from "@/lib/store/hooks";

/** v14 · proposal 6: open numbers for partners — what volunteers did, by region. No names, no photos. */
export default function PublicStats() {
  const { t, lang } = useI18n();
  const f = useFmt();
  const q = useApi(() => api14.publicStats());
  const d = q.data;
  const max = Math.max(1, ...(d?.regions.map((r) => r.hours) ?? [1]));
  return (
    <div className="container stack g24 stats14" style={{ paddingTop: 40 }}>
      <div className="stack g8">
        <h1 className="t-h1">{t("st.title")}</h1>
        <p className="secondary" style={{ maxWidth: 640 }}>{t("st.sub")}</p>
      </div>
      {q.error ? <p className="secondary">{t("st.error")}</p> : !d ? <Skeleton rows={2} height={110} /> : (
        <>
          <section className="grid cols-4 stats14-total">
            <div className="card pad stack g4"><span className="t-small secondary">{t("st.missions")}</span><b className="t-h1 num">{f.num(d.total.missions)}</b></div>
            <div className="card pad stack g4"><span className="t-small secondary">{t("st.hours")}</span><b className="t-h1 num">{f.num(d.total.hours)}</b></div>
            <div className="card pad stack g4"><span className="t-small secondary">{t("st.people")}</span><b className="t-h1 num">{f.num(d.total.people)}</b></div>
            <div className="card pad stack g4"><span className="t-small secondary">{t("st.orgs")}</span><b className="t-h1 num">{f.num(d.total.organizations)}</b></div>
          </section>
          <p className="t-small secondary row g8"><Icon name="clock" size={15} />{t("st.month", { m: f.num(d.month.missions), h: f.num(d.month.hours), p: f.num(d.month.people) })}</p>
          {d.total.impact.length > 0 && (
            <section className="card pad stack g12">
              <h2 className="t-h3 row g8"><Icon name="leaf" size={18} />{t("st.impact")}</h2>
              <div className="grid cols-3">{d.total.impact.map((x) => <div key={x.label} className="stack"><b className="t-h2 num">{f.num(x.amount)}</b><span className="t-small secondary">{impactText(x.label, t)}</span></div>)}</div>
            </section>
          )}
          <section className="card pad stack g12">
            <h2 className="t-h3">{t("st.regions")}</h2>
            {d.regions.length === 0 ? <p className="t-small secondary">{t("st.none")}</p> : (
              <ol className="stack g12">
                {d.regions.map((r) => (
                  <li key={r.province} className="stats14-row">
                    <span className="row between g8"><strong>{r.province === "—" ? t("st.unknown") : provinceLabel(r.province, lang)}</strong><span className="t-small secondary num">{t("st.rowNums", { h: f.num(r.hours), m: f.num(r.missions), p: f.num(r.people) })}</span></span>
                    <span className="stats14-bar" aria-hidden><i style={{ width: `${Math.max(3, (r.hours / max) * 100)}%` }} /></span>
                  </li>
                ))}
              </ol>
            )}
          </section>
          <p className="t-small muted">{t("st.note", { at: f.dayTime(d.at) })}</p>
        </>
      )}
    </div>
  );
}
