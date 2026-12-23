import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ClientInstallBanner } from "@/components/app/client-install-banner";
import { loadRestaurantChrome } from "@/server/services/manifest-branding";

export async function generateMetadata(): Promise<Metadata> {
  const branding = await loadRestaurantChrome();
  return {
    title: branding.name,
    applicationName: branding.name,
    manifest: "/api/manifest/client",
    appleWebApp: {
      capable: true,
      title: branding.name,
      statusBarStyle: "default",
    },
    icons: {
      apple: [{ url: "/api/icons/180", sizes: "180x180", type: "image/png" }],
    },
  };
}

export default async function ClientLayout({
  children,
}: {
  children: ReactNode;
}) {
  const branding = await loadRestaurantChrome();
  return (
    <div className="client-app bg-secondary text-secondary-foreground flex min-h-dvh flex-col">
      <div className="px-4 pt-[max(0.75rem,env(safe-area-inset-top))] empty:hidden">
        <ClientInstallBanner restaurantName={branding.name} />
      </div>
      {children}
    </div>
  );
}
