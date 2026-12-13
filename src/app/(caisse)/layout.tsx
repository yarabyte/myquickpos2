import type { Metadata } from "next";
import type { ReactNode } from "react";
import { loadManifestBranding } from "@/server/services/manifest-branding";

export async function generateMetadata(): Promise<Metadata> {
  const branding = await loadManifestBranding();
  return {
    title: `${branding.name} Caisse`,
    applicationName: `${branding.name} Caisse`,
    manifest: "/api/manifest/caisse",
    appleWebApp: {
      capable: true,
      title: `${branding.name} Caisse`,
      statusBarStyle: "default",
    },
    icons: {
      apple: [{ url: "/api/icons/180", sizes: "180x180", type: "image/png" }],
    },
  };
}

export default function CaisseLayout({ children }: { children: ReactNode }) {
  return children;
}
