import Image from "next/image";
import Link from "next/link";
import { EmptyState } from "@/components/app/empty-state";
import { Button } from "@/components/ui/button";
import { fr } from "@/i18n/fr";

export type PublicHomeProps = {
  name: string;
  logoUrl: string | null;
  address: string | null;
  phone: string | null;
};

function telHref(phone: string): string | null {
  const cleaned = phone.replace(/[^\d+]/g, "");
  if (!/^\+?\d{8,15}$/.test(cleaned)) {
    return null;
  }
  return `tel:${cleaned}`;
}

export function PublicHome({ name, logoUrl, address, phone }: PublicHomeProps) {
  const phoneHref = phone ? telHref(phone) : null;
  const hasContact = Boolean(address?.trim() || phone?.trim());

  return (
    <div className="bg-secondary text-secondary-foreground flex min-h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-3xl items-center gap-3 px-4 pt-[max(1.25rem,env(safe-area-inset-top))] pb-4">
        {logoUrl ? (
          <Image
            src={logoUrl}
            alt={fr.home.logoAlt.replace("{name}", name)}
            width={56}
            height={56}
            className="size-14 rounded-xl object-contain"
            priority
          />
        ) : (
          <span
            className="bg-accent text-accent-foreground flex size-14 items-center justify-center rounded-xl text-lg font-semibold"
            aria-hidden
          >
            {name.slice(0, 1).toUpperCase()}
          </span>
        )}
        <p className="text-lg font-semibold tracking-tight">{name}</p>
      </header>

      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <section className="bg-background space-y-5 rounded-2xl p-6 shadow-sm">
          <div className="space-y-2">
            <h1 className="text-3xl font-semibold tracking-tight">{name}</h1>
            <p className="text-muted-foreground text-base leading-relaxed">
              {fr.home.tagline}
            </p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Button asChild className="h-12 min-h-12 flex-1 text-base">
              <Link href="/c">{fr.home.signupCta}</Link>
            </Button>
            <Button
              asChild
              variant="outline"
              className="h-12 min-h-12 flex-1 text-base"
            >
              <Link href="/c">{fr.home.loginCta}</Link>
            </Button>
          </div>
        </section>

        <section
          className="bg-background rounded-2xl shadow-sm"
          aria-labelledby="menu-du-jour"
        >
          <div className="border-accent border-b-4 px-6 pt-6">
            <h2 id="menu-du-jour" className="text-xl font-semibold">
              {fr.home.menuTitle}
            </h2>
          </div>
          <EmptyState
            title={fr.home.menuEmpty}
            description={fr.home.menuEmptyHint}
          />
        </section>

        {hasContact ? (
          <section className="bg-background space-y-2 rounded-2xl p-6 shadow-sm">
            <h2 className="text-xl font-semibold">{fr.home.contactTitle}</h2>
            {address?.trim() ? (
              <p className="text-muted-foreground text-base leading-relaxed">
                {address.trim()}
              </p>
            ) : null}
            {phone?.trim() ? (
              phoneHref ? (
                <a
                  href={phoneHref}
                  className="text-primary inline-flex min-h-12 items-center text-base font-medium underline-offset-4 hover:underline"
                >
                  {phone.trim()}
                </a>
              ) : (
                <p className="text-base">{phone.trim()}</p>
              )
            ) : null}
          </section>
        ) : null}
      </main>

      <footer className="px-4 py-6 text-center">
        <Link
          href="/login"
          className="text-muted-foreground inline-flex min-h-12 items-center text-sm underline-offset-4 hover:underline"
        >
          {fr.home.staffLink}
        </Link>
      </footer>
    </div>
  );
}
