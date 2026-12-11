import { assertMoney, sumMoney, type Money } from "@/lib/money";

export type SplitEqualInput = {
  mode: "EQUAL";
  totalTtc: Money;
  parts: number;
};

export type SplitByItemInput = {
  mode: "BY_ITEM";
  totalTtc: Money;
  groups: Array<{ label: string; amountTtc: Money }>;
};

export type SplitFreeInput = {
  mode: "FREE";
  totalTtc: Money;
  amounts: Money[];
};

export type SplitBillInput =
  SplitEqualInput | SplitByItemInput | SplitFreeInput;

export function splitBill(input: SplitEqualInput | SplitFreeInput): Money[];
export function splitBill(
  input: SplitByItemInput,
): Array<{ label: string; amountTtc: Money }>;
export function splitBill(
  input: SplitBillInput,
): Money[] | Array<{ label: string; amountTtc: Money }> {
  assertMoney(input.totalTtc);

  if (input.mode === "EQUAL") {
    if (!Number.isInteger(input.parts) || input.parts < 1) {
      throw new Error("INVALID_SPLIT");
    }
    const base = Math.floor(input.totalTtc / input.parts);
    const remainder = input.totalTtc - base * input.parts;
    const shares: Money[] = [];
    for (let i = 0; i < input.parts; i += 1) {
      shares.push(base + (i < remainder ? 1 : 0));
    }
    return shares;
  }

  if (input.mode === "BY_ITEM") {
    const sum = sumMoney(input.groups.map((g) => g.amountTtc));
    if (sum !== input.totalTtc) {
      throw new Error("SPLIT_MISMATCH");
    }
    return input.groups.map((g) => ({
      label: g.label,
      amountTtc: g.amountTtc,
    }));
  }

  for (const amount of input.amounts) {
    assertMoney(amount);
  }
  const sum = sumMoney(input.amounts);
  if (sum !== input.totalTtc) {
    throw new Error("SPLIT_MISMATCH");
  }
  return [...input.amounts];
}
