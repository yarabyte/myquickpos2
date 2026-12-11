import { readFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import type { LogoRaster } from "@/server/domain/print-payload";

const MAX_WIDTH = 384; // ~48mm at 203 dpi on 80mm paper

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

/**
 * Load a local /uploads logo and convert to ESC/POS 1-bit raster.
 * Returns null if missing or conversion fails.
 */
export async function loadLogoRaster(
  logoMonoUrl: string | null | undefined,
): Promise<LogoRaster | null> {
  if (!logoMonoUrl?.startsWith("/uploads/")) {
    return null;
  }
  const filename = path.basename(logoMonoUrl);
  if (!filename || filename.includes("..")) {
    return null;
  }
  const filePath = path.join(process.cwd(), "public", "uploads", filename);
  try {
    const input = await readFile(filePath);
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
