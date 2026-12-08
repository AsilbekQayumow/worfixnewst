"use client";
import { AppShell } from "@/components/shell";
import { PendingWalkSender } from "@/components/pending-walk";

export default function VolunteerLayout({ children }: { children: React.ReactNode }) {
  return <AppShell area="volunteer"><PendingWalkSender />{children}</AppShell>;
}
