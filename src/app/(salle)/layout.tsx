import type { Metadata } from "next";
import type { ReactNode } from "react";
import { loadManifestBranding } from "@/server/services/manifest-branding";

export async function generateMetadata(): Promise<Metadata> {
  const branding = await loadManifestBranding();
  return {
    title: `${branding.name} Salle`,
    applicationName: `${branding.name} Salle`,
    manifest: "/api/manifest/salle",
    appleWebApp: {
      capable: true,
      title: `${branding.name} Salle`,
      statusBarStyle: "default",
    },
    icons: {
      apple: [{ url: "/api/icons/180", sizes: "180x180", type: "image/png" }],
    },
  };
}

export default function SalleLayout({ children }: { children: ReactNode }) {
  return children;
}
