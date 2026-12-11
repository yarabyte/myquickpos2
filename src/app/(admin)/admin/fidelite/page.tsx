import { LoyaltyAdmin } from "@/app/(admin)/admin/fidelite/loyalty-admin";
import { fr } from "@/i18n/fr";

export default function AdminLoyaltyPage() {
  return (
    <main className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          {fr.admin.loyalty}
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          {fr.loyaltyProgram.subtitle}
        </p>
      </div>
      <LoyaltyAdmin />
    </main>
  );
}
