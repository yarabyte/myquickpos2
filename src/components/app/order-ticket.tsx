"use client";

import { Minus, Plus, Trash2 } from "lucide-react";
import { MoneyDisplay } from "@/components/app/money-display";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { fr } from "@/i18n/fr";
import { sumMoney, type Money } from "@/lib/money";
import { cn } from "@/lib/utils";

export type OrderLineStatus = "DRAFT" | "SENT" | "VOIDED";

export type OrderTicketLine = {
  id: string;
  productId?: string;
  qty: number;
  name: string;
  unitPrice: Money;
  lineTotal: Money;
  options?: string[];
  comment?: string | null;
  status: OrderLineStatus;
};

type OrderTicketProps = {
  lines: OrderTicketLine[];
  total: Money;
  onVoidLine?: (lineId: string) => void;
  onChangeQty?: (lineId: string, qty: number) => void;
  onRemoveDraft?: (lineId: string) => void;
  disabled?: boolean;
  className?: string;
  footer?: React.ReactNode;
  /** Override the status hint under the title. */
  hint?: string;
};

export function OrderTicket({
  lines,
  total,
  onVoidLine,
  onChangeQty,
  onRemoveDraft,
  disabled = false,
  className,
  footer,
  hint: hintOverride,
}: OrderTicketProps) {
  const activeLines = lines.filter((l) => l.status !== "VOIDED");
  const itemCount = activeLines.reduce((n, l) => n + l.qty, 0);
  const hasSent = activeLines.some((l) => l.status === "SENT");
  const hasDraft = activeLines.some((l) => l.status === "DRAFT");
  const hint =
    hintOverride ??
    (hasDraft && hasSent
      ? fr.salle.mixedHint
      : hasSent
        ? fr.salle.sentHint
        : fr.salle.draftHint);

  return (
    <section className={cn("flex min-h-0 flex-col gap-3", className)}>
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-border pb-2">
        <div>
          <h2 className="text-lg font-semibold">{fr.salle.orderPanel}</h2>
          <p className="text-muted-foreground text-xs">{hint}</p>
        </div>
        <span className="text-muted-foreground text-sm tabular-nums">
          {itemCount} {fr.salle.articles}
        </span>
      </header>
      <ScrollArea className="min-h-0 grow pr-2">
        <ul className="divide-border/60 divide-y">
          {activeLines.length === 0 ? (
            <li className="text-muted-foreground py-8 text-center text-sm">
              {fr.common.empty}
            </li>
          ) : (
            activeLines.map((line) => {
              const editable = line.status === "DRAFT" && onChangeQty;
              const statusLabel =
                line.status === "DRAFT" ? "brouillon" : "envoyé";
              return (
                <li key={line.id} className="py-2.5">
                  <div className="flex items-center gap-2">
                    {editable ? (
                      <QtyStepper
                        qty={line.qty}
                        disabled={disabled}
                        onDecrease={() => {
                          if (line.qty <= 1) {
                            onRemoveDraft?.(line.id);
                            return;
                          }
                          onChangeQty(line.id, line.qty - 1);
                        }}
                        onIncrease={() => {
                          onChangeQty(line.id, line.qty + 1);
                        }}
                        {...(onRemoveDraft
                          ? {
                              onRemove: () => {
                                onRemoveDraft(line.id);
                              },
                            }
                          : {})}
                      />
                    ) : (
                      <span className="text-muted-foreground w-8 shrink-0 text-sm tabular-nums">
                        {line.qty}×
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <p
                        className={cn(
                          "truncate text-sm font-medium leading-tight",
                          line.status === "SENT" && "text-muted-foreground",
                        )}
                      >
                        {line.name}
                        <span className="text-muted-foreground ml-1.5 text-[10px] font-normal uppercase tracking-wide">
                          {statusLabel}
                        </span>
                      </p>
                      {line.options && line.options.length > 0 ? (
                        <p className="text-muted-foreground truncate text-xs">
                          {line.options.map((opt) => `+ ${opt}`).join(" · ")}
                        </p>
                      ) : null}
                      {line.comment ? (
                        <p className="text-muted-foreground truncate text-xs italic">
                          {line.comment}
                        </p>
                      ) : null}
                    </div>
                    <MoneyDisplay
                      amount={line.lineTotal}
                      size="sm"
                      withCurrency={false}
                      className="shrink-0"
                    />
                    {line.status === "SENT" && onVoidLine ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="text-destructive size-9 shrink-0"
                        disabled={disabled}
                        aria-label={fr.salle.voidLine}
                        onClick={() => {
                          onVoidLine(line.id);
                        }}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    ) : null}
                  </div>
                </li>
              );
            })
          )}
        </ul>
      </ScrollArea>
      <footer className="border-border shrink-0 border-t pt-3">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-base font-medium">Total</span>
          <span aria-live="polite">
            <MoneyDisplay amount={total} size="lg" />
          </span>
        </div>
        {footer}
      </footer>
    </section>
  );
}

function QtyStepper({
  qty,
  disabled,
  onDecrease,
  onIncrease,
  onRemove,
}: {
  qty: number;
  disabled?: boolean;
  onDecrease: () => void;
  onIncrease: () => void;
  onRemove?: () => void;
}) {
  return (
    <div className="flex items-center gap-1">
      <Button
        type="button"
        variant="secondary"
        size="icon"
        className="size-11"
        disabled={disabled}
        aria-label={qty <= 1 ? fr.salle.removeLine : fr.salle.decreaseQty}
        onClick={onDecrease}
      >
        {qty <= 1 ? (
          <Trash2 className="size-4" />
        ) : (
          <Minus className="size-4" />
        )}
      </Button>
      <span className="min-w-10 text-center text-lg font-semibold tabular-nums">
        {qty}
      </span>
      <Button
        type="button"
        variant="secondary"
        size="icon"
        className="size-11"
        disabled={disabled}
        aria-label={fr.salle.increaseQty}
        onClick={onIncrease}
      >
        <Plus className="size-4" />
      </Button>
      {onRemove && qty > 1 ? (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="text-destructive size-11"
          disabled={disabled}
          aria-label={fr.salle.removeLine}
          onClick={onRemove}
        >
          <Trash2 className="size-4" />
        </Button>
      ) : null}
    </div>
  );
}

/** Re-export helper for shells computing totals from lines. */
export function orderLinesTotal(lines: OrderTicketLine[]): Money {
  const amounts = lines
    .filter((l) => l.status !== "VOIDED")
    .map((l) => l.lineTotal);
  return amounts.length > 0 ? sumMoney(amounts) : 0;
}
