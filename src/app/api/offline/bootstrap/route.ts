import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireDeviceFromCookie } from "@/lib/device-auth";
import { assertSameOrigin } from "@/lib/request-origin";
import { buildOfflineBootstrap } from "@/server/services/offline-bootstrap";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request): Promise<NextResponse> {
  // Defense in depth: align with /api/sync (Origin/Referer).
  if (!assertSameOrigin(request)) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }

  let device: Awaited<ReturnType<typeof requireDeviceFromCookie>>;
  try {
    device = await requireDeviceFromCookie();
  } catch {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }

  const payload = await buildOfflineBootstrap(prisma, device.id);
  const etag = `"${payload.version}"`;
  const ifNoneMatch = request.headers.get("if-none-match");
  if (ifNoneMatch === etag) {
    return new NextResponse(null, {
      status: 304,
      headers: {
        ETag: etag,
        "Cache-Control": "private, max-age=0, must-revalidate",
      },
    });
  }

  await prisma.device.update({
    where: { id: device.id },
    data: { lastSeenAt: new Date() },
  });

  return NextResponse.json(payload, {
    headers: {
      ETag: etag,
      "Cache-Control": "private, max-age=0, must-revalidate",
    },
  });
}
