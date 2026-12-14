import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readStoredLogo } from "@/server/services/logo-store";

describe("readStoredLogo", () => {
  const dirs: string[] = [];

  afterEach(async () => {
    await Promise.all(
      dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })),
    );
  });

  it("lit le fichier disque s’il est encore présent", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "mq-store-"));
    dirs.push(dir);
    const filename = "logo-aabbccddeeff0011.webp";
    await writeFile(path.join(dir, filename), Buffer.from("disk-logo"));

    const buf = await readStoredLogo(filename, { uploadsDir: dir });
    expect(buf?.toString()).toBe("disk-logo");
  });

  it("sert le logo depuis PostgreSQL si le disque a été vidé", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "mq-store-"));
    dirs.push(dir);
    const filename = "logo-aabbccddeeff0011.webp";
    const db = {
      settings: {
        findUnique: vi.fn(async () => ({
          logoUrl: `/uploads/${filename}`,
          logoMonoUrl: "/uploads/logo-aabbccddeeff0011-mono.webp",
          logoBytes: Buffer.from("db-color"),
          logoMonoBytes: Buffer.from("db-mono"),
        })),
      },
    };

    const buf = await readStoredLogo(filename, {
      uploadsDir: dir,
      db: db as never,
    });
    expect(buf?.toString()).toBe("db-color");
  });

  it("sert la version mono depuis PostgreSQL", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "mq-store-"));
    dirs.push(dir);
    const filename = "logo-aabbccddeeff0011-mono.webp";
    const db = {
      settings: {
        findUnique: vi.fn(async () => ({
          logoUrl: "/uploads/logo-aabbccddeeff0011.webp",
          logoMonoUrl: `/uploads/${filename}`,
          logoBytes: Buffer.from("db-color"),
          logoMonoBytes: Buffer.from("db-mono"),
        })),
      },
    };

    const buf = await readStoredLogo(filename, {
      uploadsDir: dir,
      db: db as never,
    });
    expect(buf?.toString()).toBe("db-mono");
  });

  it("refuse un nom de fichier hors motif logo", async () => {
    const db = {
      settings: {
        findUnique: vi.fn(),
      },
    };
    expect(
      await readStoredLogo("../logo-aabbccddeeff0011.webp", {
        db: db as never,
      }),
    ).toBeNull();
    expect(db.settings.findUnique).not.toHaveBeenCalled();
  });

  it("n’invente pas un logo absent de la base", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "mq-store-"));
    dirs.push(dir);
    const db = {
      settings: {
        findUnique: vi.fn(async () => ({
          logoUrl: "/uploads/logo-aaaaaaaaaaaaaaaa.webp",
          logoMonoUrl: "/uploads/logo-aaaaaaaaaaaaaaaa-mono.webp",
          logoBytes: Buffer.from("db-color"),
          logoMonoBytes: Buffer.from("db-mono"),
        })),
      },
    };

    expect(
      await readStoredLogo("logo-bbbbbbbbbbbbbbbb.webp", {
        uploadsDir: dir,
        db: db as never,
      }),
    ).toBeNull();
  });
});
