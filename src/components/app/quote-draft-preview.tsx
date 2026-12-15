"use client";

import { MoneyDisplay } from "@/components/app/money-display";
import { fr } from "@/i18n/fr";
import { formatMoney } from "@/lib/money";
import { quoteAmountInWordsSentence } from "@/server/domain/amount-words-fr";
import {
  quoteDraftLineTotalTtc,
  quoteDraftTotalTtc,
  type QuoteLineDraft,
} from "@/server/domain/quote-lines";

type QuoteDraftPreviewProps = {
  companyName: string;
  companyAddress?: string | null;
  companyNiu?: string | null;
  validUntil: string;
  notes: string;
  lines: QuoteLineDraft[];
};

export function QuoteDraftPreview({
  companyName,
  companyAddress,
  companyNiu,
  validUntil,
  notes,
  lines,
}: QuoteDraftPreviewProps) {
  const visibleLines = lines.filter(
    (line) =>
      line.label.trim().length > 0 ||
      line.unitPrice.trim().length > 0 ||
      Number.parseInt(line.qty, 10) > 0,
  );
  const totalTtc = quoteDraftTotalTtc(lines);

  return (
    <section
      className="border-border bg-background space-y-4 rounded-xl border p-4 shadow-sm"
      aria-label={fr.companies.quoteDraftPreview}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-muted-foreground text-[11px] font-medium tracking-wide uppercase">
            {fr.companies.quoteDraftPreview}
          </p>
          <h3 className="mt-1 text-base font-semibold tracking-tight">
            {fr.companies.newQuote}
          </h3>
        </div>
        {validUntil ? (
          <p className="text-muted-foreground text-xs tabular-nums">
            {fr.companies.validUntil} · {validUntil}
          </p>
        ) : null}
      </div>

      <div className="border-border rounded-lg border p-3">
        <p className="text-muted-foreground text-[11px] font-medium tracking-wide uppercase">
          {fr.companies.detail}
        </p>
        <p className="mt-1 font-medium">{companyName}</p>
        {companyNiu ? (
          <p className="text-muted-foreground text-xs">NIU {companyNiu}</p>
        ) : null}
        {companyAddress ? (
          <p className="text-muted-foreground text-xs">{companyAddress}</p>
        ) : null}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[28rem] text-sm">
          <thead>
            <tr className="border-border text-muted-foreground border-b text-left text-xs">
              <th className="py-2 pr-3 font-medium">
                {fr.companies.lineLabel}
              </th>
              <th className="py-2 pr-3 text-right font-medium">
                {fr.companies.lineQtyShort}
              </th>
              <th className="py-2 pr-3 text-right font-medium">
                {fr.companies.lineUnitPriceShort}
              </th>
              <th className="py-2 text-right font-medium">
                {fr.companies.lineTotalShort}
              </th>
            </tr>
          </thead>
          <tbody>
            {visibleLines.length === 0 ? (
              <tr>
                <td
                  colSpan={4}
                  className="text-muted-foreground py-6 text-center text-xs"
                >
                  {fr.companies.quoteDraftPreviewEmpty}
                </td>
              </tr>
            ) : (
              visibleLines.map((line) => (
                <tr
                  key={line.clientId}
                  className="border-border/70 border-b last:border-0"
                >
                  <td className="py-2.5 pr-3 align-top">
                    {line.label.trim() || "—"}
                  </td>
                  <td className="py-2.5 pr-3 text-right tabular-nums align-top">
                    {line.qty || "—"}
                  </td>
                  <td className="text-muted-foreground py-2.5 pr-3 text-right tabular-nums align-top">
                    {line.unitPrice
                      ? formatMoney(Number.parseInt(line.unitPrice, 10) || 0)
                      : "—"}
                  </td>
                  <td className="py-2.5 text-right tabular-nums align-top">
                    {formatMoney(quoteDraftLineTotalTtc(line))}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="border-border flex items-baseline justify-between gap-3 border-t pt-3">
        <span className="text-sm font-medium">
          {fr.companies.quoteTotalTtc}
        </span>
        <MoneyDisplay amount={totalTtc} size="lg" />
      </div>

      <p className="text-sm font-semibold leading-snug">
        {quoteAmountInWordsSentence(totalTtc)}
      </p>

      {notes.trim() ? (
        <p className="text-muted-foreground text-xs">
          {fr.companies.quoteNotes} : {notes.trim()}
        </p>
      ) : null}

      <div className="mt-8 flex justify-end">
        <div className="w-40 text-center">
          <p className="text-sm font-semibold underline underline-offset-8">
            La Direction
          </p>
        </div>
      </div>
    </section>
  );
}
