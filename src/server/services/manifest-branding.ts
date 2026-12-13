import { prisma } from "@/lib/db";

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
