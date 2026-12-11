import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireDeviceFromCookie } from "@/lib/device-auth";
import { assertSameOrigin, clientIp } from "@/lib/request-origin";
import { syncBatchSchema } from "@/offline/sync-types";
import { processSyncBatch } from "@/server/services/sync";
import {
  SyncRateLimitError,
  assertSyncRateLimit,
} from "@/server/services/sync-rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request): Promise<NextResponse> {
  if (!assertSameOrigin(request)) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }

  let device: Awaited<ReturnType<typeof requireDeviceFromCookie>>;
  try {
    device = await requireDeviceFromCookie();
  } catch {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "INVALID_JSON" }, { status: 400 });
  }

  const parsed = syncBatchSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "VALIDATION" }, { status: 400 });
  }

  if (parsed.data.deviceId !== device.id) {
    return NextResponse.json({ error: "DEVICE_MISMATCH" }, { status: 403 });
  }

  try {
    await assertSyncRateLimit(prisma, device.id);
  } catch (error) {
    if (error instanceof SyncRateLimitError) {
      return NextResponse.json({ error: "RATE_LIMIT" }, { status: 429 });
    }
    throw error;
  }

  void clientIp(request);

  const results = await processSyncBatch(prisma, {
    deviceId: device.id,
    operations: parsed.data.operations,
  });

  await prisma.device.update({
    where: { id: device.id },
    data: { lastSeenAt: new Date() },
  });

  return NextResponse.json({ results });
}
