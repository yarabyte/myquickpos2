import { ReservationsAdmin } from "@/app/(admin)/admin/reservations/reservations-admin";
import { fr } from "@/i18n/fr";
import { getSessionUser } from "@/lib/session";

export default async function AdminReservationsPage() {
  const user = await getSessionUser();
  return (
    <main className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          {fr.reservations.title}
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          {fr.reservations.subtitle}
        </p>
      </div>
      <ReservationsAdmin staffUserId={user?.id ?? ""} />
    </main>
  );
}
