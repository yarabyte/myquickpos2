import Link from "next/link";
import {
  MapPin,
  Phone,
  QrCode,
  Sparkles,
  Ticket,
  UtensilsCrossed,
} from "lucide-react";
import { BrandMark } from "@/components/app/brand-mark";
import { Badge } from "@/components/ui/badge";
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

function formatPhoneDisplay(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.startsWith("237") && digits.length === 12) {
    const local = digits.slice(3);
    return `+237 ${local.slice(0, 3)} ${local.slice(3, 5)} ${local.slice(5, 7)} ${local.slice(7)}`;
  }
  return phone.trim();
}

const BENEFITS = [
  {
    icon: Sparkles,
    title: fr.home.benefitLoyalty,
    hint: fr.home.benefitLoyaltyHint,
  },
  {
    icon: QrCode,
    title: fr.home.benefitQr,
    hint: fr.home.benefitQrHint,
  },
  {
    icon: Ticket,
    title: fr.home.benefitVouchers,
    hint: fr.home.benefitVouchersHint,
  },
] as const;

export function PublicHome({ name, logoUrl, address, phone }: PublicHomeProps) {
  const phoneHref = phone ? telHref(phone) : null;
  const phoneLabel = phone?.trim() ? formatPhoneDisplay(phone) : null;
  const hasContact = Boolean(address?.trim() || phoneLabel);

  return (
    <div className="public-home bg-secondary text-secondary-foreground flex min-h-dvh flex-col">
      <header className="bg-secondary/90 sticky top-0 z-20 border-b border-border/50 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 px-4 py-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
          <div className="flex min-w-0 items-center gap-3">
            <BrandMark name={name} logoUrl={logoUrl} size="sm" />
            <p className="truncate text-base font-semibold tracking-tight">
              {name}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Link
              href="/login"
              className="text-muted-foreground hover:text-foreground inline-flex min-h-12 items-center px-2 text-sm underline-offset-4 hover:underline"
            >
              {fr.home.staffLink}
            </Link>
            <Button
              asChild
              className="bg-accent text-accent-foreground hover:bg-accent/90 hidden h-11 min-h-11 rounded-xl px-4 text-sm sm:inline-flex"
            >
              <Link href="/c">{fr.home.spaceCta}</Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-8 px-4 py-6 pb-28 sm:gap-10 sm:py-10 sm:pb-12">
        <section className="bg-primary text-primary-foreground relative overflow-hidden rounded-[1.75rem] px-6 py-8 shadow-sm sm:px-10 sm:py-12">
          <div
            className="bg-accent/25 pointer-events-none absolute -top-20 -right-16 size-64 rounded-full blur-3xl"
            aria-hidden
          />
          <div
            className="bg-accent/15 pointer-events-none absolute -bottom-24 left-10 size-56 rounded-full blur-3xl"
            aria-hidden
          />
          <div className="relative flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-xl space-y-5">
              <div className="flex items-center gap-3">
                <BrandMark
                  name={name}
                  logoUrl={logoUrl}
                  size="md"
                  className="ring-accent/40 ring-2 ring-offset-2 ring-offset-primary"
                />
                <p className="text-primary-foreground/70 text-sm font-medium tracking-[0.2em] uppercase">
                  {fr.home.eyebrow}
                </p>
              </div>
              <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">
                {name}
              </h1>
              <p className="text-primary-foreground/80 max-w-md text-base leading-relaxed sm:text-lg">
                {fr.home.tagline}
              </p>
            </div>
            <div className="bg-primary-foreground/5 flex w-full max-w-sm flex-col gap-3 rounded-2xl p-4 ring-1 ring-primary-foreground/10">
              <Button
                asChild
                className="bg-accent text-accent-foreground hover:bg-accent/90 h-12 min-h-12 w-full rounded-xl text-base"
              >
                <Link href="/c">{fr.home.signupCta}</Link>
              </Button>
              <Button
                asChild
                variant="ghost"
                className="text-primary-foreground hover:bg-primary-foreground/10 hover:text-primary-foreground h-12 min-h-12 w-full rounded-xl text-base"
              >
                <Link href="/c">{fr.home.loginCta}</Link>
              </Button>
              <p className="text-primary-foreground/65 text-center text-xs">
                {fr.home.signupHint}
              </p>
            </div>
          </div>
        </section>

        <section aria-labelledby="espace-client" className="space-y-4">
          <div className="space-y-1">
            <h2
              id="espace-client"
              className="text-xl font-semibold tracking-tight"
            >
              {fr.home.benefitsTitle}
            </h2>
            <p className="text-muted-foreground text-sm">
              {fr.home.benefitsHint}
            </p>
          </div>
          <ul className="grid gap-3 sm:grid-cols-3">
            {BENEFITS.map((benefit) => {
              const Icon = benefit.icon;
              return (
                <li
                  key={benefit.title}
                  className="bg-background text-foreground flex flex-col rounded-2xl p-5 shadow-sm ring-1 ring-border/60"
                >
                  <span className="bg-accent text-accent-foreground mb-4 flex size-12 items-center justify-center rounded-2xl">
                    <Icon className="size-5" aria-hidden />
                  </span>
                  <p className="text-base font-semibold">{benefit.title}</p>
                  <p className="text-muted-foreground mt-1.5 text-sm leading-relaxed">
                    {benefit.hint}
                  </p>
                </li>
              );
            })}
          </ul>
        </section>

        <section
          className="bg-background text-foreground overflow-hidden rounded-2xl shadow-sm ring-1 ring-border/60"
          aria-labelledby="menu-du-jour"
        >
          <div className="flex items-start justify-between gap-3 px-6 pt-6">
            <div className="space-y-1">
              <h2
                id="menu-du-jour"
                className="text-xl font-semibold tracking-tight"
              >
                {fr.home.menuTitle}
              </h2>
              <p className="text-muted-foreground text-sm">
                {fr.home.menuLead}
              </p>
            </div>
            <Badge className="bg-accent text-accent-foreground hover:bg-accent">
              {fr.home.menuSoon}
            </Badge>
          </div>
          <div className="mx-6 mt-5 mb-6 rounded-2xl bg-secondary/70 px-4 py-10 text-center">
            <span className="bg-accent/20 text-foreground mx-auto mb-3 flex size-12 items-center justify-center rounded-2xl">
              <UtensilsCrossed className="size-5" aria-hidden />
            </span>
            <p className="font-medium">{fr.home.menuEmpty}</p>
            <p className="text-muted-foreground mt-1 text-sm">
              {fr.home.menuEmptyHint}
            </p>
          </div>
        </section>

        {hasContact ? (
          <section className="bg-background text-foreground space-y-5 rounded-2xl p-6 shadow-sm ring-1 ring-border/60">
            <h2 className="text-xl font-semibold tracking-tight">
              {fr.home.contactTitle}
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {address?.trim() ? (
                <p className="bg-secondary/70 flex items-start gap-3 rounded-2xl px-4 py-4 text-base leading-relaxed">
                  <MapPin className="mt-0.5 size-5 shrink-0" aria-hidden />
                  <span>{address.trim()}</span>
                </p>
              ) : null}
              {phoneLabel ? (
                phoneHref ? (
                  <a
                    href={phoneHref}
                    className="bg-primary text-primary-foreground hover:bg-primary/90 inline-flex min-h-14 items-center gap-3 rounded-2xl px-4 text-base font-medium"
                  >
                    <Phone className="size-5" aria-hidden />
                    <span>
                      {fr.home.callCta} · {phoneLabel}
                    </span>
                  </a>
                ) : (
                  <p className="flex items-center gap-3 rounded-2xl px-4 py-4 text-base">
                    <Phone className="size-5 shrink-0" aria-hidden />
                    {phoneLabel}
                  </p>
                )
              ) : null}
            </div>
          </section>
        ) : null}
      </main>

      <footer className="border-border/50 mt-auto border-t px-4 py-6 pb-[calc(5.5rem+env(safe-area-inset-bottom))] sm:pb-6">
        <div className="text-muted-foreground mx-auto flex w-full max-w-5xl flex-col gap-3 text-sm sm:flex-row sm:items-center sm:justify-between">
          <p>{fr.home.footer.replace("{name}", name)}</p>
          <Link
            href="/c"
            className="hover:text-foreground inline-flex min-h-11 items-center underline-offset-4 hover:underline"
          >
            {fr.client.title}
          </Link>
        </div>
      </footer>

      <nav
        aria-label={fr.home.signupCta}
        className="bg-secondary/95 fixed inset-x-0 bottom-0 z-20 border-t border-border/60 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-md sm:hidden"
      >
        <Button
          asChild
          className="bg-accent text-accent-foreground hover:bg-accent/90 h-12 min-h-12 w-full rounded-xl text-base"
        >
          <Link href="/c">{fr.home.signupCta}</Link>
        </Button>
      </nav>
    </div>
  );
}
