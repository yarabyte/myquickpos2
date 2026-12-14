import Image from "next/image";
import Link from "next/link";
import { MapPin, Phone, QrCode, Sparkles, Ticket } from "lucide-react";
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

function BrandMark({
  name,
  logoUrl,
  size,
}: {
  name: string;
  logoUrl: string | null;
  size: "sm" | "lg";
}) {
  const box = size === "lg" ? "size-16" : "size-11";
  const px = size === "lg" ? 64 : 44;
  if (logoUrl) {
    return (
      <Image
        src={logoUrl}
        alt={fr.home.logoAlt.replace("{name}", name)}
        width={px}
        height={px}
        className={`${box} rounded-2xl object-contain`}
        priority
      />
    );
  }
  return (
    <span
      className={`bg-accent text-accent-foreground flex ${box} items-center justify-center rounded-2xl text-lg font-semibold`}
      aria-hidden
    >
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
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
      <header className="bg-secondary/95 sticky top-0 z-20 border-b border-border/60 backdrop-blur-sm">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 px-4 py-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
          <div className="flex min-w-0 items-center gap-3">
            <BrandMark name={name} logoUrl={logoUrl} size="sm" />
            <p className="truncate text-base font-semibold tracking-tight">
              {name}
            </p>
          </div>
          <Link
            href="/login"
            className="text-muted-foreground hover:text-foreground inline-flex min-h-12 shrink-0 items-center text-sm underline-offset-4 hover:underline"
          >
            {fr.home.staffLink}
          </Link>
        </div>
        <div className="bg-accent h-1" aria-hidden />
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-6 pb-28 sm:pb-10">
        <section className="bg-primary text-primary-foreground overflow-hidden rounded-3xl px-6 py-8 sm:px-10 sm:py-12">
          <div className="flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-xl space-y-4">
              <p className="text-primary-foreground/70 text-sm font-medium tracking-[0.18em] uppercase">
                {fr.home.eyebrow}
              </p>
              <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">
                {name}
              </h1>
              <p className="text-primary-foreground/80 max-w-md text-base leading-relaxed sm:text-lg">
                {fr.home.tagline}
              </p>
            </div>
            <div className="flex w-full max-w-sm flex-col gap-3">
              <Button
                asChild
                variant="secondary"
                className="bg-accent text-accent-foreground hover:bg-accent/90 h-12 min-h-12 w-full text-base"
              >
                <Link href="/c">{fr.home.signupCta}</Link>
              </Button>
              <Link
                href="/c"
                className="text-primary-foreground/85 inline-flex min-h-12 items-center justify-center text-sm underline-offset-4 hover:underline"
              >
                {fr.home.loginCta}
              </Link>
              <p className="text-primary-foreground/65 text-center text-xs">
                {fr.home.signupHint}
              </p>
            </div>
          </div>
        </section>

        <section aria-labelledby="espace-client" className="space-y-4">
          <h2 id="espace-client" className="text-lg font-semibold">
            {fr.home.benefitsTitle}
          </h2>
          <ul className="grid gap-3 sm:grid-cols-3">
            {BENEFITS.map((benefit) => {
              const Icon = benefit.icon;
              return (
                <li
                  key={benefit.title}
                  className="bg-background text-foreground rounded-2xl p-5 shadow-sm"
                >
                  <span className="bg-accent/20 text-foreground mb-3 flex size-11 items-center justify-center rounded-xl">
                    <Icon className="size-5" aria-hidden />
                  </span>
                  <p className="font-semibold">{benefit.title}</p>
                  <p className="text-muted-foreground mt-1 text-sm leading-relaxed">
                    {benefit.hint}
                  </p>
                </li>
              );
            })}
          </ul>
        </section>

        <section
          className="bg-background text-foreground rounded-2xl p-6 shadow-sm"
          aria-labelledby="menu-du-jour"
        >
          <div className="flex items-start justify-between gap-3">
            <h2 id="menu-du-jour" className="text-xl font-semibold">
              {fr.home.menuTitle}
            </h2>
            <Badge className="bg-accent text-accent-foreground hover:bg-accent">
              {fr.home.menuSoon}
            </Badge>
          </div>
          <div className="border-accent mt-5 rounded-xl border border-dashed px-4 py-8 text-center">
            <p className="font-medium">{fr.home.menuEmpty}</p>
            <p className="text-muted-foreground mt-1 text-sm">
              {fr.home.menuEmptyHint}
            </p>
          </div>
        </section>

        {hasContact ? (
          <section className="bg-background text-foreground space-y-4 rounded-2xl p-6 shadow-sm">
            <h2 className="text-xl font-semibold">{fr.home.contactTitle}</h2>
            {address?.trim() ? (
              <p className="text-muted-foreground flex items-start gap-3 text-base leading-relaxed">
                <MapPin className="mt-0.5 size-5 shrink-0" aria-hidden />
                <span>{address.trim()}</span>
              </p>
            ) : null}
            {phoneLabel ? (
              phoneHref ? (
                <a
                  href={phoneHref}
                  className="bg-secondary text-secondary-foreground hover:bg-secondary/80 inline-flex min-h-12 items-center gap-3 rounded-xl px-4 text-base font-medium"
                >
                  <Phone className="size-5" aria-hidden />
                  <span>
                    {fr.home.callCta} · {phoneLabel}
                  </span>
                </a>
              ) : (
                <p className="flex items-center gap-3 text-base">
                  <Phone className="size-5 shrink-0" aria-hidden />
                  {phoneLabel}
                </p>
              )
            ) : null}
          </section>
        ) : null}
      </main>

      <nav
        aria-label={fr.home.signupCta}
        className="bg-secondary/95 fixed inset-x-0 bottom-0 z-20 border-t border-border/60 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-sm sm:hidden"
      >
        <Button asChild className="h-12 min-h-12 w-full text-base">
          <Link href="/c">{fr.home.signupCta}</Link>
        </Button>
      </nav>
    </div>
  );
}
