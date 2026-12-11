import { CustomersAdmin } from "@/app/(admin)/admin/clients/customers-admin";
import { fr } from "@/i18n/fr";

export default function AdminClientsPage() {
  return (
    <main className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">
          {fr.customers.title}
        </h1>
        <p className="text-muted-foreground text-sm">{fr.customers.subtitle}</p>
      </header>
      <CustomersAdmin />
    </main>
  );
}
