"use client";
import { Suspense } from "react";
import { IssuesScreen } from "@/components/care/issues";

export default function Page() {
  return <Suspense fallback={null}><IssuesScreen org /></Suspense>;
}
