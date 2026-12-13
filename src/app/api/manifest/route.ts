import { NextResponse } from "next/server";
import { rateLimit } from "@/lib/rate-limit";
import { clientIp } from "@/lib/request-origin";
import { buildStaffManifest } from "@/server/domain/client-manifest";
import { loadManifestBranding } from "@/server/services/manifest-branding";

export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<NextResponse> {
  try {
    await rateLimit(`manifest-staff:${clientIp(request)}`, 60, 60);
  } catch {
    return NextResponse.json({ error: "RATE_LIMIT" }, { status: 429 });
  }

  const branding = await loadManifestBranding();
  return NextResponse.json(buildStaffManifest(branding), {
    headers: {
      "Content-Type": "application/manifest+json",
      "Cache-Control": "public, max-age=300",
    },
  });
}
