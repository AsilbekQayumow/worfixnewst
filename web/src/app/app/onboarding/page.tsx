"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { MissionCard } from "@/components/mission-card";
import { ProfileForm } from "@/components/profile-form";
import { useMe } from "@/components/providers";
import { PageHead } from "@/components/shell";
import { ButtonLink, Empty, Skeleton } from "@/components/ui";
import { useI18n } from "@/lib/i18n";
import { api } from "@/lib/store/api";
import { useApi } from "@/lib/store/hooks";

/** v14 · proposal 7: two steps: who and where I am, then a first real mission near me (or later). */
export default function Onboarding() {
  const { t } = useI18n();
  const { me, reload } = useMe();
  const router = useRouter();
  const [step, setStep] = useState<1 | 2>(1);
  if (!me) return null;
  const done = () => { try { if (!localStorage.getItem("worfix.promo.app")) localStorage.setItem("worfix.promo.app", "pending"); } catch { /* ignore */ } };
  return (
    <div style={{ maxWidth: 760 }} className="stack g16">
      <ol className="ob14-steps" aria-label={t("ob.steps")}>
        <li data-on={step === 1 || undefined} data-done={step > 1 || undefined}>{t("ob.step1")}</li>
        <li data-on={step === 2 || undefined}>{t("ob.step2")}</li>
      </ol>
      {step === 1 ? (
        <>
          <PageHead title={t("ob.title")} sub={t("ob.sub")} />
          <div className="card pad-lg">
            <ProfileForm me={me} onboarding onSaved={() => { done(); reload(); if (me.role === "volunteer") setStep(2); else router.replace("/app"); }} />
          </div>
        </>
      ) : <FirstMission />}
    </div>
  );
}

function FirstMission() {
  const { t } = useI18n();
  const q = useApi(() => api.myInsights());
  const list = q.data?.forYou.slice(0, 3) ?? [];
  return (
    <>
      <PageHead title={t("ob.firstTitle")} sub={t("ob.firstSub")} actions={<ButtonLink href="/app" variant="ghost">{t("ob.later")}</ButtonLink>} />
      {!q.data ? <Skeleton rows={2} height={150} /> : list.length === 0 ? (
        <div className="card"><Empty icon="radar" title={t("home.app.noneNear")} action={<ButtonLink href="/app/missions?agent=1" variant="primary" icon="radar">{t("home.app.agent")}</ButtonLink>} /></div>
      ) : <div className="grid cols-3">{list.map((m) => <MissionCard key={m.id} m={m} href={`/app/missions/${m.id}`} />)}</div>}
    </>
  );
}
