import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";
import { clientIp } from "@/lib/request-origin";
import { buildClientManifest } from "@/server/domain/client-manifest";

export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<NextResponse> {
  try {
    await rateLimit(`manifest-client:${clientIp(request)}`, 60, 60);
  } catch {
    return NextResponse.json({ error: "RATE_LIMIT" }, { status: 429 });
  }

  let name = "Restaurant";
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
    /* fallback branding */
  }

  return NextResponse.json(buildClientManifest({ name, primary, secondary }), {
    headers: {
      "Content-Type": "application/manifest+json",
      "Cache-Control": "public, max-age=300",
    },
  });
}
