import Link from "next/link";
import { AgingAdmin } from "@/app/(admin)/admin/impayes/aging-admin";
import { fr } from "@/i18n/fr";

export default function AdminAgingPage() {
  return (
    <main className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {fr.invoices.agingTitle}
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">
            {fr.invoices.agingSubtitle}
          </p>
        </div>
        <Link
          href="/admin/factures"
          className="text-muted-foreground hover:text-foreground text-sm underline-offset-4 hover:underline"
        >
          {fr.invoices.openInvoices}
        </Link>
      </div>
      <AgingAdmin />
    </main>
  );
}
