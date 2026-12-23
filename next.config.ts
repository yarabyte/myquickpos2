import type { NextConfig } from "next";
import withSerwistInit from "@serwist/next";
import { staticSecurityHeaders } from "./src/lib/security-headers";

const withSerwist = withSerwistInit({
  swSrc: "src/app/sw.ts",
  swDest: "public/sw.js",
  disable: process.env.NODE_ENV === "development",
  register: false,
  reloadOnOnline: false,
});

const nextConfig: NextConfig = {
  poweredByHeader: false,
  output: "standalone",
  // Local + LAN (téléphone / tablette sur le même Wi‑Fi) pour Turbopack HMR.
  // Sans ça : page figée (Blocked cross-origin … /_next/hmr).
  allowedDevOrigins: [
    "127.0.0.1",
    "localhost",
    ...(() => {
      const hosts = new Set<string>();
      const lan = process.env.DEV_LAN_HOST?.trim();
      if (lan) hosts.add(lan);
      const appUrl = process.env.APP_URL?.trim();
      if (appUrl) {
        try {
          const host = new URL(appUrl).hostname;
          if (host && host !== "localhost") hosts.add(host);
        } catch {
          /* ignore */
        }
      }
      return [...hosts];
    })(),
  ],
  serverExternalPackages: [
    "argon2",
    "@prisma/client",
    "prisma",
    "sharp",
    "fontkit",
  ],
  outputFileTracingIncludes: {
    "/*": ["./public/fonts/**"],
  },
  // Cache Components désactivé : CSP nonce via headers() + middleware.
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: staticSecurityHeaders,
      },
    ];
  },
};

export default withSerwist(nextConfig);
