import { redirect } from "next/navigation";
import { CatalogueAdmin } from "@/app/(admin)/admin/catalogue/catalogue-admin";
import { prisma } from "@/lib/db";
import { Permission, can } from "@/lib/rbac";
import { getSessionUser } from "@/lib/session";
import { fr } from "@/i18n/fr";

export default async function CataloguePage() {
  const user = await getSessionUser();
  if (!user || !can(user, Permission.CATALOG_MANAGE)) {
    redirect("/login");
  }

  const [categories, products] = await Promise.all([
    prisma.category.findMany({
      where: { deletedAt: null },
      orderBy: { sortOrder: "asc" },
    }),
    prisma.product.findMany({
      where: { deletedAt: null },
      orderBy: { sortOrder: "asc" },
    }),
  ]);

  return (
    <main className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">{fr.catalog.title}</h1>
      <CatalogueAdmin
        initialCategories={categories.map((c) => ({
          id: c.id,
          name: c.name,
          sortOrder: c.sortOrder,
        }))}
        initialProducts={products.map((p) => ({
          id: p.id,
          categoryId: p.categoryId,
          name: p.name,
          priceTtc: p.priceTtc,
          isAvailable: p.isAvailable,
          kind: p.kind,
        }))}
      />
    </main>
  );
}
