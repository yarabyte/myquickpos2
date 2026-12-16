import type { PrismaClient, Role } from "@prisma/client";

const STAFF_ROLES: Role[] = ["WAITER", "CASHIER", "MANAGER", "ADMIN"];

export type LanSnapshot = {
  restaurantName: string;
  legalName?: string;
  address?: string;
  niu?: string;
  footer?: string;
  vatRateBp: number;
  products: Array<{
    id: string;
    name: string;
    priceTtc: number;
    vatRateBp: number;
    isAvailable: boolean;
  }>;
  tables: Array<{ id: string; number: number }>;
  staff: Array<{
    id: string;
    role: Role;
    pinHash: string;
    firstName: string;
    lastName: string;
  }>;
};

/** Catalog, floor and PIN hashes for the cashier PC. Never log the result. */
export async function loadLanSnapshot(db: PrismaClient): Promise<LanSnapshot> {
  const [settings, products, tables, staff] = await Promise.all([
    db.settings.findUnique({
      where: { id: "default" },
      select: {
        name: true,
        legalName: true,
        address: true,
        niu: true,
        receiptFooter: true,
        vatRateBps: true,
      },
    }),
    db.product.findMany({
      where: { deletedAt: null },
      select: {
        id: true,
        name: true,
        priceTtc: true,
        vatRateBp: true,
        isAvailable: true,
      },
      orderBy: { sortOrder: "asc" },
      take: 2000,
    }),
    db.table.findMany({
      where: { deletedAt: null },
      select: { id: true, number: true },
      orderBy: { number: "asc" },
      take: 500,
    }),
    db.user.findMany({
      where: {
        deletedAt: null,
        isActive: true,
        role: { in: STAFF_ROLES },
        pinHash: { not: null },
      },
      select: {
        id: true,
        role: true,
        pinHash: true,
        firstName: true,
        lastName: true,
      },
      take: 200,
    }),
  ]);

  const snapshot: LanSnapshot = {
    restaurantName: settings?.name?.trim() || "MyQuickPOS",
    vatRateBp: settings?.vatRateBps ?? 1925,
    products,
    tables,
    staff: staff.flatMap((member) =>
      member.pinHash
        ? [
            {
              id: member.id,
              role: member.role,
              pinHash: member.pinHash,
              firstName: member.firstName,
              lastName: member.lastName,
            },
          ]
        : [],
    ),
  };
  const legalName = settings?.legalName?.trim();
  const address = settings?.address?.trim();
  const niu = settings?.niu?.trim();
  const footer = settings?.receiptFooter?.trim();
  if (legalName) snapshot.legalName = legalName;
  if (address) snapshot.address = address;
  if (niu) snapshot.niu = niu;
  if (footer) snapshot.footer = footer;
  return snapshot;
}
