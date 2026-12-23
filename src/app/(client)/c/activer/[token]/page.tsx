import Link from "next/link";
import { z } from "zod";
import { CustomerActivate } from "@/components/app/customer-activate";
import { GuestChrome } from "@/components/app/guest-chrome";
import { Button } from "@/components/ui/button";
import { fr } from "@/i18n/fr";
import { publicLogoUrl } from "@/lib/public-logo";
import { loadRestaurantChrome } from "@/server/services/manifest-branding";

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
  const chrome = await loadRestaurantChrome();
  const logoUrl = publicLogoUrl(chrome.logoUrl);

  if (!parsed.success) {
    return (
      <GuestChrome name={chrome.name} logoUrl={logoUrl}>
        <main className="flex flex-1 flex-col justify-center gap-5 py-6">
          <h1 className="text-center text-2xl font-semibold tracking-tight">
            {fr.client.activateTitle}
          </h1>
          <section className="bg-card space-y-4 rounded-3xl p-5 shadow-sm ring-1 ring-border/60">
            <p className="text-muted-foreground text-sm leading-relaxed">
              {fr.client.activateInvalid}
            </p>
            <Button asChild className="min-h-12 w-full rounded-xl">
              <Link href="/c">{fr.client.activateFallback}</Link>
            </Button>
          </section>
        </main>
      </GuestChrome>
    );
  }

  return (
    <CustomerActivate
      token={parsed.data}
      restaurantName={chrome.name}
      logoUrl={logoUrl}
    />
  );
}
