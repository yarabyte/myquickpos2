import type { MetadataRoute } from "next";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  let name = "MyQuickPOS";
  let primary = "#18181b";
  let secondary = "#f4f4f5";
  try {
    const settings = await prisma.settings.findUnique({
      where: { id: "default" },
    });
    if (settings) {
      name = settings.name;
      primary = settings.primary;
      secondary = settings.secondary;
    }
  } catch {
    /* build-time without DB */
  }

  return {
    name,
    short_name: name.slice(0, 12),
    description: "Gestion de restaurant — caisse, salle, fidélité",
    start_url: "/",
    display: "standalone",
    orientation: "any",
    background_color: secondary,
    theme_color: primary,
    lang: "fr",
    icons: [
      {
        src: "/api/icons/192",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/api/icons/512",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/api/icons/512-maskable",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
