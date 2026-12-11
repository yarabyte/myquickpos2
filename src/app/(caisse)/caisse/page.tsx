import { redirect } from "next/navigation";
import { CaisseShell } from "@/app/(caisse)/caisse/caisse-shell";
import { prisma } from "@/lib/db";
import { Permission, can } from "@/lib/rbac";
import { getSessionUser } from "@/lib/session";
import { getOpenSessionTotals } from "@/server/services/cash-session";
import type {
  CashSessionView,
  PosCategory,
  PosProduct,
  PosTable,
} from "@/types/pos-ui";

export default async function CaissePage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (!can(user, Permission.PAYMENT_COLLECT)) redirect("/login");

  const [openSession, zones, categories, products] = await Promise.all([
    prisma.cashSession.findFirst({
      where: { closedAt: null },
      orderBy: { openedAt: "desc" },
    }),
    prisma.zone.findMany({
      where: { deletedAt: null },
      orderBy: { sortOrder: "asc" },
      include: {
        tables: {
          where: { deletedAt: null },
          orderBy: { number: "asc" },
        },
      },
    }),
    prisma.category.findMany({
      where: { deletedAt: null },
      orderBy: { sortOrder: "asc" },
    }),
    prisma.product.findMany({
      where: { deletedAt: null, isAvailable: true },
      orderBy: { sortOrder: "asc" },
    }),
  ]);

  let sessionView: CashSessionView | null = null;
  if (openSession) {
    const totals = await getOpenSessionTotals(prisma, openSession.id);
    sessionView = {
      id: openSession.id,
      openingFloat: openSession.openingFloat,
      openedAt: openSession.openedAt.toISOString(),
      totalCollected: totals.totalCollected,
      cashBalance: totals.cashBalance,
    };
  }

  const tables: PosTable[] = zones.flatMap((zone) =>
    zone.tables.map((table) => ({
      id: table.id,
      number: table.number,
      seats: table.seats,
      status: table.status,
      zoneId: zone.id,
      zoneName: zone.name,
    })),
  );

  const catRows: PosCategory[] = categories.map((c) => ({
    id: c.id,
    name: c.name,
    sortOrder: c.sortOrder,
  }));

  const productRows: PosProduct[] = products.map((p) => ({
    id: p.id,
    categoryId: p.categoryId,
    name: p.name,
    priceTtc: p.priceTtc,
    isAvailable: p.isAvailable,
    kind: p.kind,
  }));

  return (
    <CaisseShell
      initialSession={sessionView}
      tables={tables}
      categories={catRows}
      products={productRows}
    />
  );
}
