import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  const settings = await prisma.settings.findUnique({
    where: { id: "default" },
  });

  const name = settings?.name ?? "MyQuickPOS";
  const manifest = {
    name,
    short_name: name.slice(0, 12),
    start_url: "/",
    display: "standalone",
    orientation: "any",
    background_color: settings?.secondary ?? "#f4f4f5",
    theme_color: settings?.primary ?? "#18181b",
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

  return NextResponse.json(manifest);
}
