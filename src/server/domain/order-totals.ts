import { assertMoney, type Money } from "@/lib/money";
import { applyDiscount, type DiscountType } from "@/server/domain/discount";

export type OrderLineInput = {
  id?: string;
  qty: number;
  unitPriceTtc: Money;
  vatRateBp: number;
  voided?: boolean;
};

export type OrderDiscountInput = {
  scope: "ORDER" | "LINE";
  lineId?: string;
  type: DiscountType;
  value: number;
};

export type VatBucket = {
  vatRateBp: number;
  ht: Money;
  vat: Money;
  ttc: Money;
};

export type OrderTotals = {
  totalTtc: Money;
  totalHt: Money;
  totalVat: Money;
  discountTotal: Money;
  byVatRate: VatBucket[];
};

/** Extract HT from TTC given VAT rate in basis points (1925 = 19.25%). */
export function ttcToHt(ttc: Money, vatRateBp: number): Money {
  assertMoney(ttc);
  if (!Number.isInteger(vatRateBp) || vatRateBp < 0) {
    throw new Error("INVALID_VAT_RATE");
  }
  if (vatRateBp === 0) return ttc;
  // HT = TTC * 10000 / (10000 + rateBp), round to nearest XAF
  return Math.round((ttc * 10_000) / (10_000 + vatRateBp));
}

export function computeOrderTotals(input: {
  lines: OrderLineInput[];
  discounts?: OrderDiscountInput[];
}): OrderTotals {
  const discounts = input.discounts ?? [];
  const active = input.lines.filter((l) => !l.voided);
  for (const line of active) {
    if (!Number.isInteger(line.qty) || line.qty < 1) {
      throw new Error("INVALID_QTY");
    }
    assertMoney(line.unitPriceTtc);
  }

  // Gross TTC per line after line discounts
  const lineNets = new Map<string, { ttc: Money; vatRateBp: number }>();
  let lineIndex = 0;
  let discountTotal = 0;

  for (const line of active) {
    const key = line.id ?? `__idx_${lineIndex}`;
    lineIndex += 1;
    const gross = line.qty * line.unitPriceTtc;
    const lineDiscounts = discounts.filter(
      (d) => d.scope === "LINE" && d.lineId === line.id,
    );
    let net = gross;
    for (const d of lineDiscounts) {
      const applied = applyDiscount({
        baseTtc: net,
        type: d.type,
        value: d.value,
      });
      discountTotal += applied.discountAmount;
      net = applied.netTtc;
    }
    lineNets.set(key, { ttc: net, vatRateBp: line.vatRateBp });
  }

  let subtotal = 0;
  for (const v of lineNets.values()) {
    subtotal += v.ttc;
  }

  // Order-level discounts applied proportionally across lines
  const orderDiscounts = discounts.filter((d) => d.scope === "ORDER");
  let orderDiscountLeft = 0;
  for (const d of orderDiscounts) {
    const applied = applyDiscount({
      baseTtc: subtotal,
      type: d.type,
      value: d.value,
    });
    orderDiscountLeft += applied.discountAmount;
    discountTotal += applied.discountAmount;
    subtotal = applied.netTtc;
  }

  if (orderDiscountLeft > 0 && lineNets.size > 0) {
    const entries = [...lineNets.entries()];
    const grossBefore = entries.reduce((s, [, v]) => s + v.ttc, 0);
    let allocated = 0;
    for (let i = 0; i < entries.length; i += 1) {
      const entry = entries[i];
      if (!entry) continue;
      const [key, v] = entry;
      const share =
        i === entries.length - 1
          ? orderDiscountLeft - allocated
          : Math.round((orderDiscountLeft * v.ttc) / grossBefore);
      allocated += share;
      lineNets.set(key, {
        ttc: Math.max(0, v.ttc - share),
        vatRateBp: v.vatRateBp,
      });
    }
  }

  const byRate = new Map<number, Money>();
  for (const v of lineNets.values()) {
    byRate.set(v.vatRateBp, (byRate.get(v.vatRateBp) ?? 0) + v.ttc);
  }

  const byVatRate: VatBucket[] = [];
  let totalHt = 0;
  let totalVat = 0;
  let totalTtc = 0;

  const rates = [...byRate.keys()].sort((a, b) => a - b);
  for (const vatRateBp of rates) {
    const ttc = byRate.get(vatRateBp) ?? 0;
    const ht = ttcToHt(ttc, vatRateBp);
    const vat = ttc - ht;
    byVatRate.push({ vatRateBp, ht, vat, ttc });
    totalHt += ht;
    totalVat += vat;
    totalTtc += ttc;
  }

  return {
    totalTtc,
    totalHt,
    totalVat,
    discountTotal,
    byVatRate,
  };
}
