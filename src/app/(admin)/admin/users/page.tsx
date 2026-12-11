import { redirect } from "next/navigation";
import { UsersAdmin } from "@/app/(admin)/admin/users/users-admin";
import { fr } from "@/i18n/fr";
import { Permission, can } from "@/lib/rbac";
import { getSessionUser } from "@/lib/session";

export default async function AdminUsersPage() {
  const user = await getSessionUser();
  if (!user || !can(user, Permission.USER_MANAGE)) {
    redirect("/login");
  }

  return (
    <main className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          {fr.users.title}
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          {fr.users.subtitle}
        </p>
      </div>
      <UsersAdmin actorId={user.id} actorRole={user.role} />
    </main>
  );
}
