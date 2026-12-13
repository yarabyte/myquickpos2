"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { fr } from "@/i18n/fr";
import { MoneyDisplay } from "@/components/app/money-display";
import type { Money } from "@/lib/money";

export type TableStatus = "FREE" | "OCCUPIED" | "AT_CASHIER" | "BILL_REQUESTED";

export type TableGridItem = {
  id: string;
  number: number;
  seats: number;
  status: TableStatus;
  zoneName?: string;
  totalTtc?: Money;
  covers?: number;
  articleCount?: number;
  partyCount?: number;
};

type TableGridProps = {
  tables: TableGridItem[];
  onSelect: (tableId: string) => void;
  className?: string;
};

function statusLabel(status: TableStatus): string {
  switch (status) {
    case "FREE":
      return fr.salle.free;
    case "OCCUPIED":
      return fr.salle.orderInProgress;
    case "AT_CASHIER":
      return fr.salle.invoiceAtCashier;
    case "BILL_REQUESTED":
      return fr.salle.billRequested;
  }
}

export function TableGrid({ tables, onSelect, className }: TableGridProps) {
  return (
    <PhaseGrid {...(className !== undefined ? { className } : {})}>
      {tables.map((table) => {
        const busy = table.status !== "FREE";
        const meta: string[] = [];
        if (busy && table.covers !== undefined) {
          meta.push(fr.salle.coversShort.replace("{n}", String(table.covers)));
        }
        if (busy && table.articleCount !== undefined) {
          meta.push(
            fr.salle.articlesShort.replace("{n}", String(table.articleCount)),
          );
        }
        if (busy && table.partyCount !== undefined && table.partyCount > 1) {
          meta.push(
            fr.salle.partiesInCard.replace("{n}", String(table.partyCount)),
          );
        }

        return (
          <button
            key={table.id}
            type="button"
            onClick={() => {
              onSelect(table.id);
            }}
            className={cn(
              "flex min-h-[6.5rem] flex-col items-start justify-between gap-1 rounded-xl border p-4 text-left transition-colors",
              "focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none",
              table.status === "FREE" &&
                "border-border bg-muted/40 text-muted-foreground hover:bg-muted/70",
              table.status === "OCCUPIED" &&
                "border-primary bg-primary/10 text-foreground hover:bg-primary/15",
              table.status === "AT_CASHIER" &&
                "border-accent bg-accent/10 text-foreground hover:bg-accent/20",
              table.status === "BILL_REQUESTED" &&
                "border-accent bg-accent/15 text-foreground hover:bg-accent/25 motion-safe:animate-pulse",
            )}
            aria-label={`Table ${table.number}, ${statusLabel(table.status)}${
              table.partyCount !== undefined && table.partyCount > 1
                ? `, ${fr.salle.partiesInCard.replace("{n}", String(table.partyCount))}`
                : ""
            }${table.totalTtc !== undefined ? `, ${table.totalTtc} XAF` : ""}`}
          >
            <div className="flex w-full items-start justify-between gap-2">
              <span className="text-xl font-semibold tabular-nums">
                T{table.number}
              </span>
              <span className="text-muted-foreground text-xs">
                {table.seats} pl.
              </span>
            </div>
            {table.zoneName ? (
              <span className="text-muted-foreground text-xs">
                {table.zoneName}
              </span>
            ) : null}
            <div className="mt-auto w-full space-y-1">
              <p
                className={cn(
                  "text-xs font-semibold leading-tight",
                  table.status === "FREE" && "font-medium",
                  table.status === "OCCUPIED" && "text-primary",
                  (table.status === "AT_CASHIER" ||
                    table.status === "BILL_REQUESTED") &&
                    "text-foreground",
                )}
              >
                {statusLabel(table.status)}
                {table.status === "AT_CASHIER" ||
                table.status === "BILL_REQUESTED"
                  ? ` · ${fr.salle.resumeOrder}`
                  : null}
              </p>
              {busy ? (
                <div className="flex w-full items-end justify-between gap-2">
                  <span className="text-muted-foreground text-[11px] tabular-nums">
                    {meta.length > 0 ? meta.join(" · ") : null}
                  </span>
                  {table.totalTtc !== undefined ? (
                    <MoneyDisplay amount={table.totalTtc} size="sm" />
                  ) : null}
                </div>
              ) : null}
            </div>
          </button>
        );
      })}
    </PhaseGrid>
  );
}

function PhaseGrid({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5",
        className,
      )}
    >
      {children}
    </div>
  );
}
