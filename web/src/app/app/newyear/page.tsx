"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Skeleton } from "@/components/ui";

/** v13: the New Year hub moved onto Home — old links land there. */
export default function NewYear() {
  const router = useRouter();
  useEffect(() => { router.replace("/app#newyear"); }, [router]);
  return <Skeleton rows={3} height={90} />;
}
