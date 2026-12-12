import path from "node:path";
import { writeFileSync } from "node:fs";
import type { NextConfig } from "next";

// One id per deploy (the commit in CI), baked into the client and published as /version.json so open apps can notice a newer release.
const BUILD_ID = (process.env.GITHUB_SHA ?? "dev").slice(0, 10);
try { writeFileSync(path.join(__dirname, "public/version.json"), JSON.stringify({ id: BUILD_ID })); } catch { /* read-only checkout */ }

const nextConfig: NextConfig = {
  reactStrictMode: true,
  env: { NEXT_PUBLIC_BUILD_ID: BUILD_ID },
  // Lint runs in the editor/CI; the production build only type-checks.
  eslint: { ignoreDuringBuilds: true },
  images: { unoptimized: true },
  webpack(config, { isServer }) {
    // Cloudflare Workers forbid runtime code generation, which the Node build of Firestore (gRPC/protobufjs)
    // does when it loads. Server-side rendering never talks to Firestore, so it gets the browser build there.
    if (isServer && process.env.WORFIX_TARGET === "cloudflare") {
      config.resolve.alias = { ...config.resolve.alias, "@firebase/firestore$": path.join(path.dirname(require.resolve("@firebase/firestore/package.json")), "dist/index.esm.js") };
    }
    return config;
  },
  // Same security headers on every host (Netlify: netlify.toml; Cloudflare static files: public/_headers).
  async headers() {
    return [{
      // The Telegram Mini App (/tg/*) may be framed by Telegram Web; everything else may not.
      source: "/((?!tg/).*)",
      headers: [
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "geolocation=(self), camera=(self)" },
      ],
    }, {
      source: "/tg/:path*",
      headers: [
        { key: "Content-Security-Policy", value: "frame-ancestors https://web.telegram.org https://*.telegram.org" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      ],
    }];
  },
};

export default nextConfig;
