import { assertMoney, type Money } from "@/lib/money";

export function computeChange(amountDue: Money, cashGiven: Money): Money {
  assertMoney(amountDue);
  assertMoney(cashGiven);
  if (cashGiven < amountDue) {
    throw new Error("INSUFFICIENT_CASH");
  }
  return cashGiven - amountDue;
}
