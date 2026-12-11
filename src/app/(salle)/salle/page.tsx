import { redirect } from "next/navigation";
import { SalleShell } from "@/app/(salle)/salle/salle-shell";
import { prisma } from "@/lib/db";
import { getSessionUser } from "@/lib/session";
import type { PosCategory, PosProduct, PosTable } from "@/types/pos-ui";

export default async function SallePage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  let restaurantName = "MyQuickPOS";
  try {
    const settings = await prisma.settings.findUnique({
      where: { id: "default" },
    });
    if (settings?.name) restaurantName = settings.name;
  } catch {
    // ignore
  }

  const [zones, categories, products] = await Promise.all([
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
    <SalleShell
      restaurantName={restaurantName}
      tables={tables}
      categories={catRows}
      products={productRows}
    />
  );
}
