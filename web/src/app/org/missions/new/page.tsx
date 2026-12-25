"use client";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { MissionForm } from "@/components/mission-form";
import { PageHead } from "@/components/shell";
import { Notice, Skeleton } from "@/components/ui";
import { careApi } from "@/lib/care/client";
import { useI18n } from "@/lib/i18n";
import { api } from "@/lib/store/api";
import { useApi } from "@/lib/store/hooks";

function NewMission() {
  const { t } = useI18n();
  const org = useApi(() => api.myOrganization());
  // v20: "make it a mission" on a problem opens this form filled in
  const from = useSearchParams().get("issue");
  const issue = useApi(() => (from ? careApi.issue(from) : Promise.resolve(null)), [from]);
  return (
    <div className="stack g24 enter" style={{ maxWidth: 880 }}>
      <PageHead title={t("nav.newMission")} sub={t("mf.sub")} />
      {org.data && org.data.verificationStatus !== "approved" && <Notice tone="warn">{t("mf.draftOnly")}</Notice>}
      {from && issue.data === undefined && !issue.error ? <Skeleton rows={4} height={120} /> : <MissionForm issue={issue.data?.status === "open" ? issue.data : undefined} />}
    </div>
  );
}

export default function NewMissionPage() {
  return <Suspense fallback={null}><NewMission /></Suspense>;
}
