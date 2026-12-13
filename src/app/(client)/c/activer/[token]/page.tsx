import { CustomerActivate } from "@/components/app/customer-activate";
import { fr } from "@/i18n/fr";
import Link from "next/link";
import { z } from "zod";
import { Button } from "@/components/ui/button";

const tokenParam = z
  .string()
  .min(40)
  .max(80)
  .regex(/^[A-Za-z0-9_-]+$/);

export default async function CustomerActivatePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const parsed = tokenParam.safeParse(token);
  if (!parsed.success) {
    return (
      <main className="bg-muted/30 mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-5 p-5">
        <h1 className="text-center text-2xl font-semibold tracking-tight">
          {fr.client.activateTitle}
        </h1>
        <section className="border-border bg-card space-y-4 rounded-2xl border p-5 shadow-sm">
          <p className="text-muted-foreground text-sm leading-relaxed">
            {fr.client.activateInvalid}
          </p>
          <Button asChild className="min-h-12 w-full">
            <Link href="/c">{fr.client.activateFallback}</Link>
          </Button>
        </section>
      </main>
    );
  }

  return <CustomerActivate token={parsed.data} />;
}
