"use client";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { AgentPanel } from "@/components/agent-panel";
import { Explore } from "@/components/explore";
import { CATEGORY_ICON, Icon } from "@/components/icons";
import { MissionCard } from "@/components/mission-card";
import { useMe } from "@/components/providers";
import { PageHead } from "@/components/shell";
import { Button, Empty, Skeleton, Status, Tabs, VerificationStatusTag } from "@/components/ui";
import { CATEGORIES, type Category } from "@/lib/domain/types";
import { useI18n } from "@/lib/i18n";
import { api } from "@/lib/store/api";
import { useApi } from "@/lib/store/hooks";

const MicroStrip = dynamic(() => import("@/components/care/micro").then((m) => m.MicroStrip), { ssr: false, loading: () => <Skeleton rows={1} height={264} /> });

type Tab = "explore" | "active" | "review" | "done";
const TABS: Tab[] = ["explore", "active", "review", "done"];

/** The mission lists (explore, active, waiting for review, done). Lives inside the Map menu as its list view. */
export function MissionsBoard({ embedded = false }: { embedded?: boolean }) {
  const { t } = useI18n();
  const { me } = useMe();
  const router = useRouter();
  const params = useSearchParams();
  const [agentOpen, setAgentOpen] = useState(params.get("agent") === "1");
  const initial = params.get("tab") as Tab | null;
  const [tab, setTabState] = useState<Tab>(initial && TABS.includes(initial) ? initial : "explore");
  const setTab = (v: Tab) => { setTabState(v); router.replace(`/app/map?view=list&tab=${v}`, { scroll: false }); };
  const q = useApi(() => api.myParticipations());

  const buckets = useMemo(() => {
    const out: Record<Tab, NonNullable<typeof q.data>> = { explore: [], active: [], review: [], done: [] };
    for (const x of q.data ?? []) {
      const s = x.submission?.verificationStatus;
      if (s === "approved" || s === "rejected" || x.mission.status === "closed" && !s) out.done.push(x);
      else if (s === "pending") out.review.push(x);
      else out.active.push(x);
    }
    return out;
  }, [q.data]);

  // Group by cause, the volunteer's interests first.
  const groups = useMemo(() => {
    const mine = new Set(me?.interests ?? []);
    const order = [...CATEGORIES].sort((a, b) => Number(mine.has(b)) - Number(mine.has(a)));
    return order.map((c) => ({ cat: c as Category, interest: mine.has(c), items: buckets[tab].filter((x) => x.mission.category === c) })).filter((g) => g.items.length);
  }, [buckets, tab, me]);

  return (
    <div className={`stack g24${embedded ? "" : " enter"}`}>
      {embedded ? (
        !agentOpen && <div className="row between wrap g12"><p className="secondary t-small mb-lead" style={{ maxWidth: 560 }}>{t("my.subMerged")}</p><Button variant="secondary" icon="radar" onClick={() => setAgentOpen(true)}>{t("home.app.agent")}</Button></div>
      ) : (
        <PageHead title={t("nav.missions")} sub={t("my.subMerged")} actions={!agentOpen && <Button variant="primary" icon="radar" onClick={() => setAgentOpen(true)}>{t("home.app.agent")}</Button>} />
      )}

      {agentOpen && <AgentPanel onClose={() => setAgentOpen(false)} onSaved={(ids) => { setAgentOpen(false); setTab("active"); if (ids[0]) router.push(`/app/missions/${ids[0]}`); }} />}

      <Tabs value={tab} onChange={setTab} items={[
        { value: "explore", label: t("my.explore") },
        { value: "active", label: t("my.active"), count: buckets.active.length },
        { value: "review", label: t("my.review"), count: buckets.review.length },
        { value: "done", label: t("my.done"), count: buckets.done.length },
      ]} />

      {tab === "explore" ? <div className="stack g32"><Explore base="/app/missions" />{me?.role === "volunteer" && <MicroStrip />}</div> : !q.data ? <Skeleton rows={3} height={160} /> : groups.length === 0 ? (
        <div className="card">
          <Empty icon="flag" title={t(`my.empty.${tab}`)} body={tab === "active" ? t("my.emptyBody") : undefined}
            action={tab === "active" ? <div className="row g8"><Button variant="secondary" icon="compass" onClick={() => setTab("explore")}>{t("nav.explore")}</Button><Button variant="primary" icon="radar" onClick={() => setAgentOpen(true)}>{t("home.app.agent")}</Button></div> : undefined} />
        </div>
      ) : (
        <div className="stack g32">
          {groups.map((g) => (
            <section key={g.cat} className="stack g12">
              <div className="row g12">
                <span className={`row g8 cat-${g.cat}`}><Icon name={CATEGORY_ICON[g.cat]} style={{ color: "var(--cat)" }} /><h2 className="t-h3">{t(`cat.${g.cat}`)}</h2></span>
                <span className="t-meta">{g.items.length}</span>
                {g.interest && <span className="t-small muted">{t("my.yourInterest")}</span>}
              </div>
              <div className="grid auto-fill">
                {g.items.map(({ mission: m, participant: p, submission: s }) => (
                  <MissionCard key={m.id} m={m} href={`/app/missions/${m.id}`}
                    aside={s ? <VerificationStatusTag status={s.verificationStatus} /> : p.startedAt ? <Status tone="info">{t("ms.inProgress")}</Status> : m.source === "agent" ? <Status tone="neutral">{t("md.agentMission")}</Status> : <Status tone="neutral">{t("ms.joined")}</Status>} />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}


