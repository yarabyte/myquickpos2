import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { logger } from "@/lib/logger";
import { rateLimit } from "@/lib/rate-limit";
import { clientIp } from "@/lib/request-origin";
import {
  acceptQuotePublic,
  getQuoteByPublicToken,
} from "@/server/services/quotes";

export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<NextResponse> {
  try {
    const ip = clientIp(request);
    await rateLimit(`quote-public:get:${ip}`, 60, 60);

    const url = new URL(request.url);
    const token = url.searchParams.get("token")?.trim();
    if (!token || token.length > 2000) {
      return NextResponse.json({ error: "BAD_REQUEST" }, { status: 400 });
    }

    const quote = await getQuoteByPublicToken(prisma, token);
    return NextResponse.json({
      id: quote.id,
      status: quote.status,
      validUntil: quote.validUntil.toISOString(),
      totalTtc: quote.totalTtc,
      notes: quote.notes,
      company: { legalName: quote.company.legalName },
      lines: quote.lines.map((l) => ({
        label: l.label,
        qty: l.qty,
        unitPrice: l.unitPrice,
      })),
    });
  } catch (error) {
    const code = error instanceof Error ? error.message : "ERROR";
    const status =
      code === "RATE_LIMIT"
        ? 429
        : code === "QUOTE_EXPIRED" || code === "INVALID_TOKEN"
          ? 403
          : code === "NOT_FOUND" || code === "QUOTE_NOT_AVAILABLE"
            ? 404
            : 400;
    if (status >= 500) {
      logger.error({ err: error }, "public quote GET failed");
    }
    return NextResponse.json({ error: code }, { status });
  }
}

const acceptSchema = z
  .object({
    token: z.string().min(10).max(2000),
    date: z.coerce.date(),
    slot: z.string().min(1).max(40),
    covers: z.number().int().min(1).max(500),
  })
  .strict();

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const ip = clientIp(request);
    await rateLimit(`quote-public:post:${ip}`, 20, 60);

    const raw: unknown = await request.json();
    const parsed = acceptSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ error: "BAD_REQUEST" }, { status: 400 });
    }

    const quote = await acceptQuotePublic(prisma, parsed.data);
    return NextResponse.json({
      id: quote.id,
      status: quote.status,
      acceptedAt: quote.acceptedAt?.toISOString() ?? null,
    });
  } catch (error) {
    const code = error instanceof Error ? error.message : "ERROR";
    const status =
      code === "RATE_LIMIT"
        ? 429
        : code === "QUOTE_EXPIRED" || code === "INVALID_TOKEN"
          ? 403
          : code === "NOT_FOUND"
            ? 404
            : 400;
    if (status >= 500) {
      logger.error({ err: error }, "public quote POST failed");
    }
    return NextResponse.json({ error: code }, { status });
  }
}
