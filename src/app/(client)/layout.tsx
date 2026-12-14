import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ClientInstallBanner } from "@/components/app/client-install-banner";
import { prisma } from "@/lib/db";

async function restaurantBranding(): Promise<{
  name: string;
  primary: string;
}> {
  try {
    const settings = await prisma.settings.findUnique({
      where: { id: "default" },
      select: { name: true, primary: true },
    });
    return {
      name: settings?.name?.trim() || "Restaurant",
      primary: settings?.primary ?? "#18181b",
    };
  } catch {
    return { name: "Restaurant", primary: "#18181b" };
  }
}

export async function loadClientBranding(): Promise<{
  name: string;
  logoUrl: string | null;
}> {
  try {
    const settings = await prisma.settings.findUnique({
      where: { id: "default" },
      select: { name: true, logoUrl: true },
    });
    return {
      name: settings?.name?.trim() || "Restaurant",
      logoUrl: settings?.logoUrl ?? null,
    };
  } catch {
    return { name: "Restaurant", logoUrl: null };
  }
}

export async function generateMetadata(): Promise<Metadata> {
  const branding = await restaurantBranding();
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
  const branding = await restaurantBranding();
  return (
    <div className="client-app bg-secondary text-secondary-foreground flex min-h-dvh flex-col">
      <div className="px-4 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <ClientInstallBanner restaurantName={branding.name} />
      </div>
      {children}
    </div>
  );
}
