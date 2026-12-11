import { redirect } from "next/navigation";
import { DashboardAdmin } from "@/app/(admin)/admin/dashboard-admin";
import { fr } from "@/i18n/fr";
import { Permission, can } from "@/lib/rbac";
import { getSessionUser } from "@/lib/session";

export default async function AdminHomePage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (!can(user, Permission.STATS_VIEW)) redirect("/login");

  return (
    <main className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          {fr.dashboard.title}
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          {fr.dashboard.subtitle}
        </p>
      </div>
      <DashboardAdmin />
    </main>
  );
}
