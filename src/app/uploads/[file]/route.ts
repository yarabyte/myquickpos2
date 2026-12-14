import { NextResponse } from "next/server";
import { z } from "zod";
import { logger } from "@/lib/logger";
import { rateLimit } from "@/lib/rate-limit";
import { clientIp } from "@/lib/request-origin";
import { readStoredLogo } from "@/server/services/logo-store";
import {
  detectLogoMime,
  isSafeUploadFilename,
} from "@/server/services/upload-files";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const fileParam = z
  .string()
  .regex(/^logo-[a-f0-9]{16}(?:-mono)?\.(?:webp|svg)$/);

function contentTypeFor(mime: string): string {
  if (mime === "image/svg+xml") return "image/svg+xml";
  if (mime === "image/webp") return "image/webp";
  return "application/octet-stream";
}

export async function GET(
  request: Request,
  context: { params: Promise<{ file: string }> },
): Promise<NextResponse> {
  try {
    const ip = clientIp(request);
    await rateLimit(`uploads:get:${ip}`, 120, 60);

    const { file: raw } = await context.params;
    const parsed = fileParam.safeParse(raw);
    if (!parsed.success || !isSafeUploadFilename(parsed.data)) {
      return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    }

    const filename = parsed.data;
    const buf = await readStoredLogo(filename);
    if (!buf) {
      return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    }
    const mime = detectLogoMime(buf);
    if (!mime || (mime !== "image/webp" && mime !== "image/svg+xml")) {
      return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    }

    const headers = new Headers({
      "Content-Type": contentTypeFor(mime),
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "public, max-age=86400, immutable",
      "Content-Disposition": `inline; filename="${filename}"`,
    });
    if (mime === "image/svg+xml") {
      headers.set(
        "Content-Security-Policy",
        "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      );
    }

    return new NextResponse(new Uint8Array(buf), { status: 200, headers });
  } catch (error) {
    const code = error instanceof Error ? error.message : "ERROR";
    if (code === "RATE_LIMIT") {
      return NextResponse.json({ error: "RATE_LIMIT" }, { status: 429 });
    }
    logger.error({ err: error }, "upload GET failed");
    return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  }
}
