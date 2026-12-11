"use client";
import { Fragment } from "react";
import { AppShell } from "@/components/shell";
import { PendingWalkSender } from "@/components/pending-walk";
import { AppPromo } from "@/components/app-promo";
import { RewardHost } from "@/components/reward";

export default function VolunteerLayout({ children }: { children: React.ReactNode }) {
  return <AppShell area="volunteer"><Fragment key="pw"><PendingWalkSender /><RewardHost /><AppPromo /></Fragment><Fragment key="page">{children}</Fragment></AppShell>;
}
