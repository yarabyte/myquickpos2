"use client";

import { formatMoney, type Money } from "@/lib/money";
import { cn } from "@/lib/utils";

type ProductTileProps = {
  name: string;
  priceTtc: Money;
  unavailable?: boolean;
  categoryColor?: string;
  onAdd: () => void;
  className?: string;
};

export function ProductTile({
  name,
  priceTtc,
  unavailable = false,
  categoryColor,
  onAdd,
  className,
}: ProductTileProps) {
  return (
    <button
      type="button"
      disabled={unavailable}
      onClick={onAdd}
      className={cn(
        "flex min-h-[6.875rem] min-w-[8.75rem] flex-col justify-between rounded-xl border border-border bg-card p-3 text-left shadow-sm transition-colors",
        "hover:border-primary/50 hover:bg-accent/5 focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none",
        "disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      style={
        categoryColor
          ? { borderTopWidth: 3, borderTopColor: categoryColor }
          : undefined
      }
      aria-label={`${name}, ${formatMoney(priceTtc)}`}
    >
      <span className="line-clamp-2 text-base font-medium leading-snug">
        {name}
      </span>
      <span className="text-lg font-semibold tabular-nums">
        {formatMoney(priceTtc)}
      </span>
    </button>
  );
}
