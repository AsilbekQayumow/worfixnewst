"use client";
import { DemoBanner } from "@/components/demo-banner";
import { LangSwitch } from "@/components/lang-switch";
import { Logo } from "@/components/brand";

/** v16: one calm, card for every sign-in screen, beside the WORFIX flag. */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <DemoBanner />
      <div className="auth16">
        <header className="auth16-top">
          <Logo />
          <LangSwitch />
        </header>
        <div className="auth16-grid">
          <img src="/brand/f_logo.webp" alt="" width={1615} height={1235} className="auth16-flag" />
          <main className="auth16-card enter">{children}</main>
        </div>
      </div>
    </>
  );
}
