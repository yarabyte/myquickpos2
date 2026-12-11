import { QuotePublicAccept } from "@/components/app/quote-public-accept";
import { MoneyDisplay } from "@/components/app/money-display";
import { prisma } from "@/lib/db";
import { fr } from "@/i18n/fr";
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

export default async function PublicQuotePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const result = await loadPublicQuote(token);

  if (!result.ok) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-lg flex-col gap-4 p-6">
        <h1 className="text-2xl font-semibold">{fr.quotePublic.title}</h1>
        <p className="text-destructive text-sm">
          {result.code === "QUOTE_EXPIRED"
            ? fr.quotePublic.expired
            : fr.quotePublic.invalid}
        </p>
      </main>
    );
  }

  const { quote } = result;

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col gap-6 p-6">
      <header>
        <h1 className="text-2xl font-semibold">{fr.quotePublic.title}</h1>
        <p className="text-muted-foreground text-sm">
          {quote.company.legalName}
        </p>
      </header>

      <section className="border-border rounded-lg border">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b">
              <th className="p-3">{fr.companies.lineLabel}</th>
              <th className="p-3">{fr.companies.lineQty}</th>
              <th className="p-3 text-right">{fr.companies.lineUnitPrice}</th>
            </tr>
          </thead>
          <tbody>
            {quote.lines.map((line) => (
              <tr key={line.id} className="border-b">
                <td className="p-3">{line.label}</td>
                <td className="p-3">{line.qty}</td>
                <td className="p-3 text-right tabular-nums">
                  {line.unitPrice}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <div className="flex justify-between font-semibold">
        <span>Total TTC</span>
        <MoneyDisplay amount={quote.totalTtc} />
      </div>

      <QuotePublicAccept token={token} />
    </main>
  );
}
