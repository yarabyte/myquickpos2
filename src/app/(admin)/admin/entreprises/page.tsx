import { CompaniesAdmin } from "@/app/(admin)/admin/entreprises/companies-admin";
import { fr } from "@/i18n/fr";

export default function AdminCompaniesPage() {
  return (
    <main className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          {fr.companies.title}
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          {fr.companies.subtitle}
        </p>
      </div>
      <CompaniesAdmin />
    </main>
  );
}
