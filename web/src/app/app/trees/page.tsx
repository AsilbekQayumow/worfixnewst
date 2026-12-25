"use client";
import { Suspense } from "react";
import { TreesScreen } from "@/components/care/trees";

export default function Page() {
  return <Suspense fallback={null}><TreesScreen /></Suspense>;
}
