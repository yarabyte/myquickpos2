import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PublicHome } from "@/components/app/public-home";
import { fr } from "@/i18n/fr";
import { prisma } from "@/lib/db";
import { isSafeUploadFilename } from "@/server/services/upload-files";

function publicLogoUrl(logoUrl: string | null | undefined): string | null {
  if (!logoUrl?.startsWith("/uploads/")) {
    return null;
  }
  const filename = logoUrl.slice("/uploads/".length);
  return isSafeUploadFilename(filename) ? logoUrl : null;
}

async function loadPublicHome() {
  try {
    const settings = await prisma.settings.findUnique({
      where: { id: "default" },
      select: {
        name: true,
        logoUrl: true,
        address: true,
        phone: true,
        installCompletedAt: true,
      },
    });
    if (!settings?.installCompletedAt) {
      return null;
    }
    return {
      name: settings.name.trim() || "Restaurant",
      logoUrl: publicLogoUrl(settings.logoUrl),
      address: settings.address,
      phone: settings.phone,
    };
  } catch {
    return null;
  }
}

export async function generateMetadata(): Promise<Metadata> {
  const home = await loadPublicHome();
  const name = home?.name ?? fr.appName;
  return {
    title: name,
    description: `${name} — ${fr.home.tagline}`,
  };
}

export default async function HomePage() {
  const home = await loadPublicHome();
  if (!home) {
    redirect("/setup");
  }

  return <PublicHome {...home} />;
}
