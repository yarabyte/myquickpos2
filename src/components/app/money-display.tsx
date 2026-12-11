import { formatMoney, type Money } from "@/lib/money";
import { cn } from "@/lib/utils";

type MoneyDisplayProps = {
  amount: Money;
  withCurrency?: boolean;
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
};

const sizeClass: Record<NonNullable<MoneyDisplayProps["size"]>, string> = {
  sm: "text-base font-medium",
  md: "text-xl font-semibold",
  lg: "text-3xl font-semibold",
  xl: "text-4xl font-bold tracking-tight",
};

export function MoneyDisplay({
  amount,
  withCurrency = true,
  size = "md",
  className,
}: MoneyDisplayProps) {
  return (
    <span
      className={cn("tabular-nums", sizeClass[size], className)}
      aria-label={formatMoney(amount, withCurrency)}
    >
      {formatMoney(amount, withCurrency)}
    </span>
  );
}
