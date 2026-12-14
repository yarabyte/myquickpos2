import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/db";
import {
  getUploadsDir,
  isSafeUploadFilename,
} from "@/server/services/upload-files";

type DbClient = PrismaClient | Prisma.TransactionClient;

export type LogoStoreOptions = {
  uploadsDir?: string;
  db?: DbClient;
};

function toBuffer(
  value: Uint8Array | Buffer | null | undefined,
): Buffer | null {
  if (!value || value.byteLength === 0) return null;
  return Buffer.isBuffer(value) ? value : Buffer.from(value);
}

async function restoreDiskCopy(
  uploadsDir: string,
  filename: string,
  buf: Buffer,
): Promise<void> {
  try {
    await mkdir(uploadsDir, { recursive: true });
    await writeFile(path.join(uploadsDir, filename), buf);
  } catch {
    /* lecture DB suffisante si le disque est en lecture seule */
  }
}

/** Lit un logo /uploads : disque d’abord, puis copie PostgreSQL. */
export async function readStoredLogo(
  filename: string,
  options?: LogoStoreOptions,
): Promise<Buffer | null> {
  if (!isSafeUploadFilename(filename)) {
    return null;
  }

  const uploadsDir = options?.uploadsDir ?? getUploadsDir();
  try {
    return await readFile(path.join(uploadsDir, filename));
  } catch {
    /* fichier absent après déploiement ou cwd standalone */
  }

  const allowDb =
    options?.db !== undefined || options?.uploadsDir === undefined;
  if (!allowDb) {
    return null;
  }

  const db = options?.db ?? prisma;
  const settings = await db.settings.findUnique({
    where: { id: "default" },
    select: {
      logoUrl: true,
      logoMonoUrl: true,
      logoBytes: true,
      logoMonoBytes: true,
    },
  });
  if (!settings) return null;

  const expected = `/uploads/${filename}`;
  const bytes =
    settings.logoUrl === expected
      ? toBuffer(settings.logoBytes)
      : settings.logoMonoUrl === expected
        ? toBuffer(settings.logoMonoBytes)
        : null;
  if (!bytes) return null;

  await restoreDiskCopy(uploadsDir, filename, bytes);
  return bytes;
}
