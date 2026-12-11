import { assertMoney, type Money } from "@/lib/money";

export type DiscountType = "PERCENT" | "AMOUNT";

export type ApplyDiscountInput = {
  baseTtc: Money;
  type: DiscountType;
  /** PERCENT: 0–100 ; AMOUNT: XAF entier */
  value: number;
};

export type ApplyDiscountResult = {
  discountAmount: Money;
  netTtc: Money;
};

export function applyDiscount(input: ApplyDiscountInput): ApplyDiscountResult {
  assertMoney(input.baseTtc);

  if (input.type === "PERCENT") {
    if (
      !Number.isInteger(input.value) ||
      input.value < 0 ||
      input.value > 100
    ) {
      throw new Error("INVALID_DISCOUNT");
    }
    const discountAmount = Math.min(
      input.baseTtc,
      Math.round((input.baseTtc * input.value) / 100),
    );
    return {
      discountAmount,
      netTtc: input.baseTtc - discountAmount,
    };
  }

  if (!Number.isInteger(input.value) || input.value < 0) {
    throw new Error("INVALID_DISCOUNT");
  }
  const discountAmount = Math.min(input.baseTtc, input.value);
  return {
    discountAmount,
    netTtc: input.baseTtc - discountAmount,
  };
}
