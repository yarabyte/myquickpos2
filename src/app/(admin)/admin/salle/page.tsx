import { redirect } from "next/navigation";
import { FloorAdmin } from "@/app/(admin)/admin/salle/floor-admin";
import { prisma } from "@/lib/db";
import { Permission, can } from "@/lib/rbac";
import { getSessionUser } from "@/lib/session";
import { fr } from "@/i18n/fr";

export default async function AdminFloorPage() {
  const user = await getSessionUser();
  if (!user || !can(user, Permission.TABLE_MANAGE)) {
    redirect("/login");
  }

  const zones = await prisma.zone.findMany({
    where: { deletedAt: null },
    orderBy: { sortOrder: "asc" },
    include: {
      tables: {
        where: { deletedAt: null },
        orderBy: { number: "asc" },
      },
    },
  });

  return (
    <main className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          {fr.admin.floor}
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          {fr.salle.adminSubtitle}
        </p>
      </div>
      <FloorAdmin
        initialZones={zones.map((zone) => ({
          id: zone.id,
          name: zone.name,
          tables: zone.tables.map((t) => ({
            id: t.id,
            number: t.number,
            seats: t.seats,
          })),
        }))}
      />
    </main>
  );
}
