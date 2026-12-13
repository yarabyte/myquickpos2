import { createHash } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import type { AppDeviceKind } from "@/lib/device-kind";

export type BootstrapPayload = {
  version: string;
  branding: {
    name: string;
    primary: string;
    secondary: string;
    accent: string;
    logoUrl: string | null;
  };
  device: {
    id: string;
    name: string;
    kind: AppDeviceKind;
    stationCode: string;
    ephemeralManagerPinExpiresAt: string | null;
  };
  users: Array<{
    id: string;
    firstName: string;
    lastName: string;
    role: string;
    /** Never include phone or pinHash */
  }>;
  categories: Array<{
    id: string;
    name: string;
    sortOrder: number;
  }>;
  products: Array<{
    id: string;
    name: string;
    priceTtc: number;
    vatRateBp: number;
    categoryId: string;
    kind: string;
    outlet: string;
    isAvailable: boolean;
    updatedAt: string;
  }>;
  tables: Array<{
    id: string;
    zoneId: string;
    number: number;
    seats: number;
    status: string;
  }>;
  zones: Array<{ id: string; name: string; sortOrder: number }>;
};

export async function buildOfflineBootstrap(
  db: PrismaClient,
  deviceId: string,
): Promise<BootstrapPayload> {
  const device = await db.device.findFirstOrThrow({
    where: { id: deviceId, isActive: true },
    include: {
      users: {
        include: {
          user: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              role: true,
              isActive: true,
              deletedAt: true,
            },
          },
        },
      },
    },
  });

  const [settings, categories, products, zones, tables] = await Promise.all([
    db.settings.findUnique({ where: { id: "default" } }),
    db.category.findMany({
      where: { deletedAt: null },
      orderBy: { sortOrder: "asc" },
    }),
    db.product.findMany({
      where: { deletedAt: null },
      orderBy: { sortOrder: "asc" },
    }),
    db.zone.findMany({
      where: { deletedAt: null },
      orderBy: { sortOrder: "asc" },
    }),
    db.table.findMany({
      where: { deletedAt: null },
      orderBy: { number: "asc" },
    }),
  ]);

  const payload: BootstrapPayload = {
    version: "",
    branding: {
      name: settings?.name ?? "MyQuickPOS",
      primary: settings?.primary ?? "#18181b",
      secondary: settings?.secondary ?? "#f4f4f5",
      accent: settings?.accent ?? "#2563eb",
      logoUrl: settings?.logoUrl ?? null,
    },
    device: {
      id: device.id,
      name: device.name,
      kind: device.kind,
      stationCode: device.stationCode,
      ephemeralManagerPinExpiresAt: device.ephemeralManagerPinExpiresAt
        ? device.ephemeralManagerPinExpiresAt.toISOString()
        : null,
    },
    users: device.users
      .filter((du) => du.user.isActive && !du.user.deletedAt)
      .map((du) => ({
        id: du.user.id,
        firstName: du.user.firstName,
        lastName: du.user.lastName,
        role: du.user.role,
      })),
    categories: categories.map((c) => ({
      id: c.id,
      name: c.name,
      sortOrder: c.sortOrder,
    })),
    products: products.map((p) => ({
      id: p.id,
      name: p.name,
      priceTtc: p.priceTtc,
      vatRateBp: p.vatRateBp,
      categoryId: p.categoryId,
      kind: p.kind,
      outlet: p.outlet,
      isAvailable: p.isAvailable,
      updatedAt: p.updatedAt.toISOString(),
    })),
    tables: tables.map((t) => ({
      id: t.id,
      zoneId: t.zoneId,
      number: t.number,
      seats: t.seats,
      status: t.status,
    })),
    zones: zones.map((z) => ({
      id: z.id,
      name: z.name,
      sortOrder: z.sortOrder,
    })),
  };

  const version = createHash("sha256")
    .update(JSON.stringify({ ...payload, version: undefined }))
    .digest("hex")
    .slice(0, 32);
  payload.version = version;
  return payload;
}

export async function refreshEphemeralManagerPin(
  db: PrismaClient,
  deviceId: string,
  pin: string,
): Promise<{ expiresAt: Date }> {
  const { hashPin } = await import("@/server/services/pin");
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const ephemeralManagerPinHash = await hashPin(pin);
  await db.device.update({
    where: { id: deviceId },
    data: {
      ephemeralManagerPinHash,
      ephemeralManagerPinExpiresAt: expiresAt,
    },
  });
  return { expiresAt };
}
