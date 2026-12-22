"use client";

import { CategoryMark } from "@/components/app/category-mark";
import { formatMoney, type Money } from "@/lib/money";
import { categoryTone, categoryToneClass } from "@/lib/salle-category-style";
import { cn } from "@/lib/utils";

type ProductTileProps = {
  name: string;
  priceTtc: Money;
  categoryName?: string;
  unavailable?: boolean;
  onAdd: () => void;
  className?: string;
};

export function ProductTile({
  name,
  priceTtc,
  categoryName,
  unavailable = false,
  onAdd,
  className,
}: ProductTileProps) {
  const tone = categoryTone(categoryName ?? name);
  const colors = categoryToneClass(tone);

  return (
    <button
      type="button"
      disabled={unavailable}
      onClick={onAdd}
      className={cn(
        "flex min-h-[5.75rem] min-w-0 flex-col justify-between gap-2 rounded-xl border border-border border-t-4 p-2.5 text-left shadow-sm transition-colors",
        "hover:border-primary/50 focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none",
        "disabled:cursor-not-allowed disabled:opacity-50",
        colors.tile,
        className,
      )}
      aria-label={`${name}, ${formatMoney(priceTtc)}`}
    >
      <span className="flex items-start gap-1.5">
        <CategoryMark
          name={categoryName ?? name}
          className={cn("mt-0.5", colors.mark)}
        />
        <span className="line-clamp-2 text-sm font-medium leading-snug sm:text-base">
          {name}
        </span>
      </span>
      <span className="text-base font-semibold tabular-nums whitespace-nowrap">
        {formatMoney(priceTtc)}
      </span>
    </button>
  );
}
