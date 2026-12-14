import path from "node:path";
import { NextResponse } from "next/server";
import sharp from "sharp";
import { prisma } from "@/lib/db";
import { z } from "zod";
import { readStoredLogo } from "@/server/services/logo-store";
import { isSafeUploadFilename } from "@/server/services/upload-files";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const sizeParam = z.enum(["180", "192", "512", "512-maskable"]);

function parseHex(color: string): { r: number; g: number; b: number } {
  const hex = color.replace("#", "");
  const full =
    hex.length === 3
      ? hex
          .split("")
          .map((c) => c + c)
          .join("")
      : hex.padEnd(6, "0").slice(0, 6);
  return {
    r: Number.parseInt(full.slice(0, 2), 16) || 24,
    g: Number.parseInt(full.slice(2, 4), 16) || 24,
    b: Number.parseInt(full.slice(4, 6), 16) || 27,
  };
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ size: string }> },
): Promise<NextResponse> {
  const { size: raw } = await context.params;
  const parsed = sizeParam.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "INVALID_SIZE" }, { status: 400 });
  }

  const maskable = parsed.data === "512-maskable";
  const px =
    parsed.data === "180" ? 180 : parsed.data.startsWith("192") ? 192 : 512;

  let primary = "#18181b";
  let logoUrl: string | null = null;
  try {
    const settings = await prisma.settings.findUnique({
      where: { id: "default" },
    });
    if (settings) {
      primary = settings.primary;
      logoUrl = settings.logoUrl;
    }
  } catch {
    /* ignore */
  }

  const bg = parseHex(primary);
  let base = sharp({
    create: {
      width: px,
      height: px,
      channels: 3,
      background: bg,
    },
  });

  if (logoUrl?.startsWith("/uploads/")) {
    try {
      const filename = path.basename(logoUrl);
      if (isSafeUploadFilename(filename)) {
        const buf = await readStoredLogo(filename);
        if (!buf) {
          throw new Error("LOGO_MISSING");
        }
        const inset = maskable ? Math.round(px * 0.2) : Math.round(px * 0.12);
        const logoSize = px - inset * 2;
        const resized = await sharp(buf)
          .resize(logoSize, logoSize, { fit: "contain", background: bg })
          .png()
          .toBuffer();
        base = sharp({
          create: {
            width: px,
            height: px,
            channels: 3,
            background: bg,
          },
        }).composite([{ input: resized, top: inset, left: inset }]);
      }
    } catch {
      /* solid color fallback */
    }
  }

  const png = await base.png().toBuffer();
  return new NextResponse(new Uint8Array(png), {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
