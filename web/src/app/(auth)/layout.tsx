"use client";
import Link from "next/link";
import { DemoBanner } from "@/components/demo-banner";
import { LangSwitch } from "@/components/lang-switch";
import { Icon } from "@/components/icons";
import { useI18n } from "@/lib/i18n";

/** v16: one calm, centred card for every sign-in screen (Mutolaa-style), on a soft green field. */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  const { t } = useI18n();
  return (
    <>
      <DemoBanner />
      <div className="auth16">
        <header className="auth16-top">
          <Link href="/" className="auth16-home" aria-label={t("nav.home")}><Icon name="arrowLeft" size={18} /><span>worfix.uz</span></Link>
          <LangSwitch />
        </header>
        <main className="auth16-card enter">{children}</main>
      </div>
    </>
  );
}
