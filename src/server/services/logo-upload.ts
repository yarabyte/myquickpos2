import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { detectLogoMime, getUploadsDir } from "@/server/services/upload-files";

const MAX_BYTES = 1024 * 1024;
const ALLOWED = new Set(["image/png", "image/webp", "image/svg+xml"]);

export {
  detectLogoMime,
  getUploadsDir,
  isSafeUploadFilename,
} from "@/server/services/upload-files";

export async function saveLogoUpload(
  input: Buffer | File,
  options?: { uploadsDir?: string },
): Promise<{
  logoUrl: string;
  logoMonoUrl: string;
  logoBytes: Buffer;
  logoMonoBytes: Buffer;
}> {
  const buffer = Buffer.isBuffer(input)
    ? input
    : Buffer.from(await input.arrayBuffer());

  if (buffer.byteLength > MAX_BYTES) {
    throw new Error("FILE_TOO_LARGE");
  }

  const mime = detectLogoMime(buffer);
  if (!mime || !ALLOWED.has(mime)) {
    throw new Error("INVALID_TYPE");
  }

  const uploadsDir = options?.uploadsDir ?? getUploadsDir();
  await mkdir(uploadsDir, { recursive: true });
  const hash = createHash("sha256").update(buffer).digest("hex").slice(0, 16);

  if (mime === "image/svg+xml") {
    const { default: DOMPurify } = await import("isomorphic-dompurify");
    const cleaned = DOMPurify.sanitize(buffer.toString("utf8"), {
      USE_PROFILES: { svg: true, svgFilters: true },
    });
    const filename = `logo-${hash}.svg`;
    const logoBytes = Buffer.from(cleaned, "utf8");
    await writeFile(path.join(uploadsDir, filename), logoBytes);
    const url = `/uploads/${filename}`;
    return {
      logoUrl: url,
      logoMonoUrl: url,
      logoBytes,
      logoMonoBytes: logoBytes,
    };
  }

  const filename = `logo-${hash}.webp`;
  const monoName = `logo-${hash}-mono.webp`;
  const logoBytes = await sharp(buffer).webp({ quality: 90 }).toBuffer();
  const logoMonoBytes = await sharp(buffer)
    .greyscale()
    .webp({ quality: 90 })
    .toBuffer();
  await writeFile(path.join(uploadsDir, filename), logoBytes);
  await writeFile(path.join(uploadsDir, monoName), logoMonoBytes);

  return {
    logoUrl: `/uploads/${filename}`,
    logoMonoUrl: `/uploads/${monoName}`,
    logoBytes,
    logoMonoBytes,
  };
}
