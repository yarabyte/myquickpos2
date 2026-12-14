import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterEach, describe, expect, it } from "vitest";
import { loadLogoDataUrl, loadLogoRaster } from "@/server/services/logo-raster";

describe("logo raster / data URL", () => {
  const dirs: string[] = [];

  afterEach(async () => {
    await Promise.all(
      dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })),
    );
  });

  it("convertit un logo local en raster ESC/POS", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "mq-raster-"));
    dirs.push(dir);
    const filename = "logo-aabbccddeeff0011-mono.webp";
    await sharp({
      create: { width: 32, height: 16, channels: 3, background: "#000000" },
    })
      .webp()
      .toFile(path.join(dir, filename));

    const raster = await loadLogoRaster(`/uploads/${filename}`, {
      uploadsDir: dir,
    });
    expect(raster).not.toBeNull();
    expect(raster?.width).toBeGreaterThan(0);
    expect(raster?.dataBase64.length).toBeGreaterThan(0);
  });

  it("refuse un chemin hors /uploads", async () => {
    expect(await loadLogoRaster("https://evil.example/x.webp")).toBeNull();
    expect(await loadLogoDataUrl("/etc/passwd")).toBeNull();
  });

  it("lit le logo en base si le fichier disque a disparu", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "mq-data-db-"));
    dirs.push(dir);
    const filename = "logo-aabbccddeeff0011.webp";
    const buf = await sharp({
      create: { width: 40, height: 20, channels: 3, background: "#112233" },
    })
      .webp()
      .toBuffer();

    const dataUrl = await loadLogoDataUrl(`/uploads/${filename}`, {
      uploadsDir: dir,
      db: {
        settings: {
          findUnique: async () => ({
            logoUrl: `/uploads/${filename}`,
            logoMonoUrl: "/uploads/logo-aabbccddeeff0011-mono.webp",
            logoBytes: buf,
            logoMonoBytes: buf,
          }),
        },
      } as never,
    });
    expect(dataUrl).toMatch(/^data:image\/webp;base64,/);
  });

  it("produit une data URL pour l’impression navigateur", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "mq-data-"));
    dirs.push(dir);
    const filename = "logo-aabbccddeeff0011.webp";
    const buf = await sharp({
      create: { width: 40, height: 20, channels: 3, background: "#112233" },
    })
      .webp()
      .toBuffer();
    await writeFile(path.join(dir, filename), buf);

    const dataUrl = await loadLogoDataUrl(`/uploads/${filename}`, {
      uploadsDir: dir,
    });
    expect(dataUrl).toMatch(/^data:image\/webp;base64,/);
  });
});
