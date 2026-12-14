import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterEach, describe, expect, it } from "vitest";
import { saveLogoUpload } from "@/server/services/logo-upload";
import {
  detectLogoMime,
  isSafeUploadFilename,
} from "@/server/services/upload-files";

const PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

describe("logo upload", () => {
  const dirs: string[] = [];

  afterEach(async () => {
    await Promise.all(
      dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })),
    );
  });

  it("détecte PNG, WebP et SVG par magic bytes", async () => {
    const webp = await sharp(PNG_1X1).webp().toBuffer();
    expect(detectLogoMime(PNG_1X1)).toBe("image/png");
    expect(detectLogoMime(webp)).toBe("image/webp");
    expect(
      detectLogoMime(
        Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'></svg>"),
      ),
    ).toBe("image/svg+xml");
    expect(detectLogoMime(Buffer.from("not-an-image"))).toBeNull();
  });

  it("refuse un nom de fichier hors motif logo", () => {
    expect(isSafeUploadFilename("logo-aabbccddeeff0011.webp")).toBe(true);
    expect(isSafeUploadFilename("logo-aabbccddeeff0011-mono.webp")).toBe(true);
    expect(isSafeUploadFilename("logo-aabbccddeeff0011.svg")).toBe(true);
    expect(isSafeUploadFilename("../logo-aabbccddeeff0011.webp")).toBe(false);
    expect(isSafeUploadFilename("secret.webp")).toBe(false);
  });

  it("enregistre un PNG et produit une version mono", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "mq-logo-"));
    dirs.push(dir);
    const saved = await saveLogoUpload(PNG_1X1, { uploadsDir: dir });
    expect(saved.logoUrl).toMatch(/^\/uploads\/logo-[a-f0-9]{16}\.webp$/);
    expect(saved.logoMonoUrl).toMatch(
      /^\/uploads\/logo-[a-f0-9]{16}-mono\.webp$/,
    );
    const color = await readFile(path.join(dir, path.basename(saved.logoUrl)));
    const mono = await readFile(
      path.join(dir, path.basename(saved.logoMonoUrl)),
    );
    expect(color.byteLength).toBeGreaterThan(0);
    expect(mono.byteLength).toBeGreaterThan(0);
    expect(saved.logoBytes.equals(color)).toBe(true);
    expect(saved.logoMonoBytes.equals(mono)).toBe(true);
  });

  it("refuse un fichier trop gros ou d’un type interdit", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "mq-logo-"));
    dirs.push(dir);
    await expect(
      saveLogoUpload(Buffer.alloc(1024 * 1024 + 1, 1), { uploadsDir: dir }),
    ).rejects.toThrow("FILE_TOO_LARGE");
    await expect(
      saveLogoUpload(Buffer.from("GIF89a"), { uploadsDir: dir }),
    ).rejects.toThrow("INVALID_TYPE");
  });
});
