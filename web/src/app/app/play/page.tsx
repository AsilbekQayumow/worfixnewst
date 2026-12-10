"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect } from "react";
import { Skeleton } from "@/components/ui";

/** v13: Play moved into Chat — old links and notifications still land in the right place. */
function Go() {
  const router = useRouter();
  const tab = useSearchParams().get("tab") ?? "today";
  useEffect(() => { router.replace(`/app/chat?tab=play&p=${tab}`); }, [router, tab]);
  return <Skeleton rows={3} height={90} />;
}
export default function PlayPage() {
  return <Suspense fallback={null}><Go /></Suspense>;
}
