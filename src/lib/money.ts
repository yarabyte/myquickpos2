/** Integer XAF amount. Never use floats for money. */
export type Money = number;

export function isMoney(value: unknown): value is Money {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    Number.isFinite(value) &&
    value >= 0
  );
}

export function assertMoney(value: unknown): asserts value is Money {
  if (!isMoney(value)) {
    throw new Error("INVALID_MONEY");
  }
}

export function sumMoney(values: readonly Money[]): Money {
  let total = 0;
  for (const v of values) {
    assertMoney(v);
    total += v;
  }
  return total;
}

/** Format with thin spaces as thousands separators. */
export function formatMoney(amount: Money, withCurrency = true): string {
  assertMoney(amount);
  const formatted = amount
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");
  return withCurrency ? `${formatted} XAF` : formatted;
}
