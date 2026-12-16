import { cache } from "react";
import { prisma } from "@/lib/db";

/** One settings read per request, shared by the client layout and /c. */
export const loadRestaurantChrome = cache(
  async (): Promise<{
    name: string;
    primary: string;
    logoUrl: string | null;
  }> => {
    try {
      const settings = await prisma.settings.findUnique({
        where: { id: "default" },
        select: { name: true, primary: true, logoUrl: true },
      });
      return {
        name: settings?.name?.trim() || "Restaurant",
        primary: settings?.primary ?? "#18181b",
        logoUrl: settings?.logoUrl ?? null,
      };
    } catch {
      return { name: "Restaurant", primary: "#18181b", logoUrl: null };
    }
  },
);

export async function loadManifestBranding(): Promise<{
  name: string;
  primary: string;
  secondary: string;
}> {
  try {
    const settings = await prisma.settings.findUnique({
      where: { id: "default" },
    });
    if (settings) {
      return {
        name: settings.name,
        primary: settings.primary,
        secondary: settings.secondary,
      };
    }
  } catch {
    /* fallback branding */
  }
  return {
    name: "Restaurant",
    primary: "#18181b",
    secondary: "#f4f4f5",
  };
}

export async function loadClientBranding(): Promise<{
  name: string;
  logoUrl: string | null;
}> {
  const chrome = await loadRestaurantChrome();
  return { name: chrome.name, logoUrl: chrome.logoUrl };
}
