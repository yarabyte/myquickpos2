import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { logger } from "@/lib/logger";
import { rateLimit } from "@/lib/rate-limit";
import { clientIp } from "@/lib/request-origin";
import { handleWasenderWebhook } from "@/server/services/wasender-webhook";

export const runtime = "nodejs";

export async function POST(request: Request): Promise<Response> {
  const ip = clientIp(request);
  try {
    await rateLimit(`webhook:wasender:${ip}`, 120, 60);
  } catch {
    return NextResponse.json({ error: "rate_limit" }, { status: 429 });
  }

  const signature = request.headers.get("x-webhook-signature");
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }

  try {
    const result = await handleWasenderWebhook(prisma, { signature, body });
    if (!result.ok) {
      return NextResponse.json(
        { error: "unauthorized" },
        { status: result.status },
      );
    }
    return NextResponse.json({
      received: true,
      duplicate: result.duplicate ?? false,
    });
  } catch (error) {
    logger.error({ err: error }, "wasender webhook failed");
    // Do not ACK as success — allow provider retry on transient failures.
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }
}
