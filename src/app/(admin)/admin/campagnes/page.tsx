import Link from "next/link";
import { redirect } from "next/navigation";
import { CampaignsAdmin } from "@/app/(admin)/admin/campagnes/campaigns-admin";
import { fr } from "@/i18n/fr";
import { Permission, can } from "@/lib/rbac";
import { getSessionUser } from "@/lib/session";

export default async function CampagnesPage() {
  const user = await getSessionUser();
  if (!user || !can(user, Permission.CAMPAIGN_SEND)) {
    redirect("/login");
  }

  return (
    <main className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {fr.campaigns.title}
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">
            {fr.campaigns.subtitle}
          </p>
        </div>
        <Link
          href="/admin/whatsapp"
          className="text-muted-foreground hover:text-foreground text-sm underline-offset-4 hover:underline"
        >
          {fr.campaigns.openWhatsapp}
        </Link>
      </div>
      <CampaignsAdmin />
    </main>
  );
}
