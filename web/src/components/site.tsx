"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { homeForRole } from "@/lib/domain/permissions";
import { useI18n } from "@/lib/i18n";
import { Logo } from "./brand";
import { GlassRow } from "./glass";
import { Icon } from "./icons";
import { LangSwitch } from "./lang-switch";
import { useMe, useTheme } from "./providers";
import { DemoBanner } from "./demo-banner";

export function SiteHeader() {
  const { t } = useI18n();
  const { me } = useMe();
  const { theme, toggle } = useTheme();
  const path = usePathname();
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 8);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  const links = [
    { href: "/missions", label: t("site.missions") },
    { href: "/organizations", label: t("site.orgs") },
    { href: "/verify", label: t("site.verify") },
  ];
  return (
    <header className="site-head" data-scrolled={scrolled}>
      <div className="container">
        <Logo />
        <GlassRow className="site-nav" aria-label={t("nav.main")} active="a[aria-current=page]" k={path} follow>
          {links.map((l) => <Link key={l.href} href={l.href} aria-current={path.startsWith(l.href) ? "page" : undefined}>{l.label}</Link>)}
        </GlassRow>
        <div className="row g8" style={{ marginLeft: "auto" }}>
          <LangSwitch />
          <button type="button" className="btn btn-ghost btn-sm btn-icon hide-sm" onClick={toggle} aria-label={theme === "dark" ? t("a.lightMode") : t("a.darkMode")}>
            <Icon name={theme === "dark" ? "sun" : "moon"} size={16} />
          </button>
          {me ? (
            <Link href={homeForRole(me.role)} className="btn btn-primary btn-sm">{t("site.openApp")}</Link>
          ) : (
            <>
              <Link href="/login" className="btn btn-ghost btn-sm hide-sm">{t("site.login")}</Link>
              <Link href="/login" className="btn btn-ghost btn-sm btn-icon only-sm" aria-label={t("site.login")} title={t("site.login")}><Icon name="user" size={18} /></Link>
              <Link href="/register" className="btn btn-primary btn-sm">{t("site.join")}</Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

export function SiteFooter() {
  const { t } = useI18n();
  return (
    <footer className="site-foot">
      <div className="container">
        <Logo />
        <p className="t-small secondary">{t("site.made")}</p>
        <nav className="t-small" aria-label={t("nav.main")}>
          <Link href="/missions">{t("site.missions")}</Link>
          <Link href="/organizations">{t("site.orgs")}</Link>
          <Link href="/verify">{t("site.verify")}</Link>
          <Link href="/stats">{t("st.nav")}</Link>
          <Link href="/register?type=organization">{t("site.forOrgs")}</Link>
          <Link href="/download">{t("dl.nav")}</Link>
          <Link href="/contact">{t("site.contact")}</Link>
        </nav>
      </div>
    </footer>
  );
}

export function SiteFrame({ children }: { children: ReactNode }) {
  return (
    <>
      <DemoBanner />
      <SiteHeader />
      <main id="main">{children}</main>
      <SiteFooter />
    </>
  );
}
