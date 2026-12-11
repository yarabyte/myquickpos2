import Link from "next/link";
import { fr } from "@/i18n/fr";

export default function OfflinePage() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="text-2xl font-semibold">{fr.common.offline}</h1>
      <p className="text-muted-foreground max-w-sm">
        {fr.offline.fallbackBody}
      </p>
      <Link
        href="/salle"
        className="text-primary underline-offset-4 hover:underline"
      >
        {fr.salle.title}
      </Link>
      <Link
        href="/caisse"
        className="text-primary underline-offset-4 hover:underline"
      >
        {fr.caisse.title}
      </Link>
    </main>
  );
}
