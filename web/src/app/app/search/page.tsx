"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { PersonRow } from "@/components/person-row";
import { PageHead } from "@/components/shell";
import { Empty, Skeleton } from "@/components/ui";
import { useFmt, useI18n } from "@/lib/i18n";
import { api } from "@/lib/store/api";
import { useApi } from "@/lib/store/hooks";

/** v14 · proposal 12: one search for missions, people and organizations. */
export default function GlobalSearch() {
  const { t } = useI18n();
  const f = useFmt();
  const [text, setText] = useState("");
  const [needle, setNeedle] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { input.current?.focus(); }, []);
  useEffect(() => { const id = setTimeout(() => setNeedle(text.trim()), 250); return () => clearTimeout(id); }, [text]);
  const missions = useApi(() => (needle.length >= 2 ? api.listMissions({ scope: "public", q: needle }) : Promise.resolve(null)), [needle]);
  const people = useApi(() => (needle.length >= 2 ? api.people(needle) : Promise.resolve(null)), [needle]);
  const orgs = useApi(() => (needle.length >= 2 ? api.publicOrganizations() : Promise.resolve(null)), [needle]);
  const low = needle.toLowerCase();
  const orgHits = (orgs.data ?? []).filter((o) => `${o.name} ${o.city} ${o.description}`.toLowerCase().includes(low)).slice(0, 5);
  const loading = needle.length >= 2 && (!missions.data || !people.data || !orgs.data);
  const none = needle.length >= 2 && !loading && !missions.data?.length && !people.data?.length && !orgHits.length;
  return (
    <div className="stack g20 enter" style={{ maxWidth: 760 }}>
      <PageHead title={t("gs.title")} />
      <label className="search14">
        <Icon name="search" size={18} />
        <input ref={input} type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder={t("gs.ph")} aria-label={t("gs.title")} />
      </label>
      {needle.length < 2 ? <p className="t-small secondary">{t("gs.hint")}</p> : loading ? <Skeleton rows={3} /> : none ? (
        <div className="card"><Empty icon="search" title={t("gs.none")} /></div>
      ) : (
        <>
          {!!missions.data?.length && (
            <section className="stack g8"><h2 className="t-h3">{t("nav.missions")}</h2>
              <div className="card rows">{missions.data.slice(0, 6).map((m) => (
                <Link key={m.id} href={`/app/missions/${m.id}`} className="row-item">
                  <span className={`cat-${m.category}`}><span className="cat-dot" /></span>
                  <span className="stack grow" style={{ minWidth: 0 }}><span className="clamp2" style={{ fontWeight: 500 }}>{m.title}</span><span className="t-small secondary truncate">{f.dayTime(m.date)} · {m.location}</span></span>
                  <Icon name="chevronRight" size={16} className="muted" />
                </Link>))}</div>
            </section>
          )}
          {!!people.data?.length && (
            <section className="stack g8"><h2 className="t-h3">{t("gs.people")}</h2>
              <div className="card rows">{people.data.slice(0, 6).map((p) => <PersonRow key={p.id} p={p} />)}</div>
            </section>
          )}
          {!!orgHits.length && (
            <section className="stack g8"><h2 className="t-h3">{t("site.orgs")}</h2>
              <div className="card rows">{orgHits.map((o) => (
                <Link key={o.id} href={`/app/orgs/${o.id}`} className="row-item">
                  <Icon name="building" className="muted" />
                  <span className="stack grow" style={{ minWidth: 0 }}><strong className="truncate">{o.name}</strong><span className="t-small secondary truncate">{o.city}</span></span>
                  <Icon name="chevronRight" size={16} className="muted" />
                </Link>))}</div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
