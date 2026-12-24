import type { Metadata, Viewport } from "next";
import { LiquidFilter } from "@/components/glass";
import { PointerFx } from "@/components/pointer-fx";
import { Providers } from "@/components/providers";
import { PwaRegister } from "@/components/pwa";
import { UtmCapture } from "@/components/utm-capture";
// Self-hosted (not next/font/google): a build in a sandboxed CI runner can't always reach
// fonts.googleapis.com, and next/font/google's build-time fetch has no graceful fallback for that.
// These npm packages bundle the actual woff2 files, so the build never touches the network for fonts.
// Nunito and JetBrains Mono are only used by the card editor; the files load when a card needs them.
import "@fontsource-variable/nunito/wght.css";
import "@fontsource-variable/jetbrains-mono/wght.css";
import "./globals.css";
import "./theme-play.css";
import "./theme-winter.css";
import "@fontsource-variable/onest/wght.css";
import "./theme-app.css";
import "./theme-aurora.css";
import "./theme-live.css";
import "./theme-polish.css";
import "@fontsource-variable/host-grotesk/wght.css";
import "./theme-premium.css";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://worfix.uz"),
  title: { default: "WORFIX — ko‘ngillilik, tasdiqlangan natija bilan", template: "%s · WORFIX" },
  description: "Atrofingizdagi haqiqiy ko‘ngillilik missiyalari: bajaring, surat va GPS bilan isbotlang, XP, Fixcoin va sertifikat oling.",
  icons: { icon: [{ url: "/favicon.ico", sizes: "any" }, { url: "/worfix-logo.svg", type: "image/svg+xml" }], apple: "/icons/apple-touch-icon.png" },
  openGraph: { siteName: "WORFIX", type: "website", locale: "uz_UZ" },
  twitter: { card: "summary_large_image" },
  appleWebApp: { capable: true, title: "WORFIX", statusBarStyle: "black-translucent" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: [{ media: "(prefers-color-scheme: light)", color: "#bfe6ff" }, { media: "(prefers-color-scheme: dark)", color: "#08170f" }],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="uz" suppressHydrationWarning>
      <head>
        {/* v13: open the connections the app needs at once (Firestore, sign-in) instead of when the first request is made */}
        {process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID && <>
          <link rel="preconnect" href="https://firestore.googleapis.com" crossOrigin="" />
          <link rel="preconnect" href="https://identitytoolkit.googleapis.com" crossOrigin="" />
          <link rel="preconnect" href="https://securetoken.googleapis.com" crossOrigin="" />
        </>}
        <script
          // Set the theme before paint so dark-mode users don't see a light flash.
          dangerouslySetInnerHTML={{ __html: `try{var t=localStorage.getItem("worfix.theme")||(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light");document.documentElement.dataset.theme=t;var l=localStorage.getItem("worfix.lang");if(l)document.documentElement.lang=l}catch(e){}` }}
        />
      </head>
      <body>
        <Providers>{children}</Providers>
        <PwaRegister />
        <PointerFx />
        <LiquidFilter />
        <UtmCapture />
      </body>
    </html>
  );
}
