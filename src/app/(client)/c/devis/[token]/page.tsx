import { GuestChrome } from "@/components/app/guest-chrome";
import { MoneyDisplay } from "@/components/app/money-display";
import { QuotePublicAccept } from "@/components/app/quote-public-accept";
import { fr } from "@/i18n/fr";
import { prisma } from "@/lib/db";
import { publicLogoUrl } from "@/lib/public-logo";
import { loadRestaurantChrome } from "@/server/services/manifest-branding";
import { getQuoteByPublicToken } from "@/server/services/quotes";

async function loadPublicQuote(token: string) {
  try {
    const quote = await getQuoteByPublicToken(prisma, token);
    return { ok: true as const, quote };
  } catch (error) {
    const code = error instanceof Error ? error.message : "ERROR";
    return { ok: false as const, code };
  }
}

function formatValidUntil(value: Date): string {
  return new Intl.DateTimeFormat("fr-FR", {
    timeZone: "Africa/Douala",
    day: "2-digit",
    month: "long",
    year: "numeric",
  }).format(value);
}

export default async function PublicQuotePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const [result, chrome] = await Promise.all([
    loadPublicQuote(token),
    loadRestaurantChrome(),
  ]);
  const logoUrl = publicLogoUrl(chrome.logoUrl);

  if (!result.ok) {
    return (
      <GuestChrome name={chrome.name} logoUrl={logoUrl}>
        <main className="flex flex-1 flex-col gap-4 py-4">
          <h1 className="text-2xl font-semibold tracking-tight">
            {fr.quotePublic.title}
          </h1>
          <section className="bg-card rounded-3xl p-5 shadow-sm ring-1 ring-border/60">
            <p className="text-destructive text-sm leading-relaxed">
              {result.code === "QUOTE_EXPIRED"
                ? fr.quotePublic.expired
                : fr.quotePublic.invalid}
            </p>
          </section>
        </main>
      </GuestChrome>
    );
  }

  const { quote } = result;

  return (
    <GuestChrome name={chrome.name} logoUrl={logoUrl}>
      <main className="flex flex-1 flex-col gap-5 py-2">
        <header className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">
            {fr.quotePublic.title}
          </h1>
          <p className="text-muted-foreground text-sm">
            {quote.company.legalName}
          </p>
          <p className="text-muted-foreground text-xs">
            {fr.quotePublic.validUntil.replace(
              "{date}",
              formatValidUntil(quote.validUntil),
            )}
          </p>
        </header>

        <section className="bg-card overflow-hidden rounded-3xl shadow-sm ring-1 ring-border/60">
          <h2 className="border-border/60 border-b px-4 py-3 text-sm font-semibold">
            {fr.quotePublic.lines}
          </h2>
          <ul className="divide-border/60 divide-y">
            {quote.lines.map((line) => (
              <li
                key={line.id}
                className="flex items-start justify-between gap-3 px-4 py-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium leading-snug">
                    {line.label}
                  </p>
                  <p className="text-muted-foreground text-xs tabular-nums">
                    {fr.quotePublic.qty} {line.qty}
                  </p>
                </div>
                <MoneyDisplay amount={line.unitPrice} size="sm" />
              </li>
            ))}
          </ul>
        </section>

        <div className="bg-primary text-primary-foreground flex items-center justify-between rounded-2xl px-4 py-4">
          <span className="text-sm font-medium">{fr.quotePublic.totalTtc}</span>
          <MoneyDisplay amount={quote.totalTtc} size="md" />
        </div>

        <QuotePublicAccept token={token} />
      </main>
    </GuestChrome>
  );
}
