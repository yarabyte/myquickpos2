import { readFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import type { LogoRaster } from "@/server/domain/print-payload";
import {
  detectLogoMime,
  getUploadsDir,
  isSafeUploadFilename,
} from "@/server/services/upload-files";

const MAX_WIDTH = 384; // ~48mm at 203 dpi on 80mm paper
const TICKET_LOGO_WIDTH = 280;

function packMonoBits(
  raw: Buffer,
  width: number,
  height: number,
): { widthBytes: number; data: Buffer } {
  const widthBytes = Math.ceil(width / 8);
  const data = Buffer.alloc(widthBytes * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const gray = raw[y * width + x] ?? 255;
      if (gray < 128) {
        const byteIndex = y * widthBytes + (x >> 3);
        const current = data[byteIndex] ?? 0;
        data[byteIndex] = current | (0x80 >> (x & 7));
      }
    }
  }
  return { widthBytes, data };
}

function resolveUploadPath(
  logoUrl: string | null | undefined,
  uploadsDir?: string,
): string | null {
  if (!logoUrl?.startsWith("/uploads/")) {
    return null;
  }
  const filename = path.basename(logoUrl);
  if (!isSafeUploadFilename(filename)) {
    return null;
  }
  return path.join(uploadsDir ?? getUploadsDir(), filename);
}

async function readUpload(
  logoUrl: string | null | undefined,
  uploadsDir?: string,
): Promise<Buffer | null> {
  const filePath = resolveUploadPath(logoUrl, uploadsDir);
  if (!filePath) return null;
  try {
    return await readFile(filePath);
  } catch {
    return null;
  }
}

/**
 * Load a local /uploads logo and convert to ESC/POS 1-bit raster.
 * Returns null if missing or conversion fails.
 */
export async function loadLogoRaster(
  logoMonoUrl: string | null | undefined,
  options?: { uploadsDir?: string },
): Promise<LogoRaster | null> {
  const input = await readUpload(logoMonoUrl, options?.uploadsDir);
  if (!input) return null;
  try {
    const { data, info } = await sharp(input)
      .resize({ width: MAX_WIDTH, withoutEnlargement: true })
      .greyscale()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const width = info.width;
    const height = info.height;
    const { data: packed } = packMonoBits(data, width, height);
    return {
      width,
      height,
      dataBase64: packed.toString("base64"),
    };
  } catch {
    return null;
  }
}

/** Compact color logo as a data URL for browser-printed tickets. */
export async function loadLogoDataUrl(
  logoUrl: string | null | undefined,
  options?: { uploadsDir?: string },
): Promise<string | null> {
  const input = await readUpload(logoUrl, options?.uploadsDir);
  if (!input) return null;
  try {
    const webp = await sharp(input)
      .resize({
        width: TICKET_LOGO_WIDTH,
        height: 160,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality: 82 })
      .toBuffer();
    return `data:image/webp;base64,${webp.toString("base64")}`;
  } catch {
    const mime = detectLogoMime(input);
    if (!mime) return null;
    return `data:${mime};base64,${input.toString("base64")}`;
  }
}
