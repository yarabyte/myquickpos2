import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import DOMPurify from "isomorphic-dompurify";
import sharp from "sharp";

const MAX_BYTES = 1024 * 1024;
const ALLOWED = new Set(["image/png", "image/webp", "image/svg+xml"]);

function detectMime(buffer: Buffer): string | null {
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return "image/png";
  }
  if (
    buffer.length >= 12 &&
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP"
  ) {
    return "image/webp";
  }
  const head = buffer.subarray(0, 256).toString("utf8").trimStart();
  if (head.startsWith("<svg") || head.startsWith("<?xml")) {
    return "image/svg+xml";
  }
  return null;
}

export async function saveLogoUpload(
  file: File,
): Promise<{ logoUrl: string; logoMonoUrl: string }> {
  if (file.size > MAX_BYTES) {
    throw new Error("FILE_TOO_LARGE");
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const mime = detectMime(buffer);
  if (!mime || !ALLOWED.has(mime)) {
    throw new Error("INVALID_TYPE");
  }

  const uploadsDir = path.join(process.cwd(), "public", "uploads");
  await mkdir(uploadsDir, { recursive: true });
  const hash = createHash("sha256").update(buffer).digest("hex").slice(0, 16);

  if (mime === "image/svg+xml") {
    const cleaned = DOMPurify.sanitize(buffer.toString("utf8"), {
      USE_PROFILES: { svg: true, svgFilters: true },
    });
    const filename = `logo-${hash}.svg`;
    await writeFile(path.join(uploadsDir, filename), cleaned, "utf8");
    const url = `/uploads/${filename}`;
    return { logoUrl: url, logoMonoUrl: url };
  }

  const filename = `logo-${hash}.webp`;
  const monoName = `logo-${hash}-mono.webp`;
  await sharp(buffer)
    .webp({ quality: 90 })
    .toFile(path.join(uploadsDir, filename));
  await sharp(buffer)
    .greyscale()
    .webp({ quality: 90 })
    .toFile(path.join(uploadsDir, monoName));

  return {
    logoUrl: `/uploads/${filename}`,
    logoMonoUrl: `/uploads/${monoName}`,
  };
}
