"use client";
import { Fragment } from "react";
import { AppShell } from "@/components/shell";
import { PendingWalkSender } from "@/components/pending-walk";
import { RewardHost } from "@/components/reward";

export default function VolunteerLayout({ children }: { children: React.ReactNode }) {
  return <AppShell area="volunteer"><Fragment key="pw"><PendingWalkSender /><RewardHost /></Fragment><Fragment key="page">{children}</Fragment></AppShell>;
}
