import Link from "next/link";
import { WhatsAppAdmin } from "@/app/(admin)/admin/whatsapp/whatsapp-admin";
import { fr } from "@/i18n/fr";

export default function AdminWhatsAppPage() {
  return (
    <main className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {fr.whatsapp.title}
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">
            {fr.whatsapp.subtitle}
          </p>
        </div>
        <Link
          href="/admin/campagnes"
          className="text-muted-foreground hover:text-foreground text-sm underline-offset-4 hover:underline"
        >
          {fr.whatsapp.openCampaigns}
        </Link>
      </div>
      <WhatsAppAdmin />
    </main>
  );
}
