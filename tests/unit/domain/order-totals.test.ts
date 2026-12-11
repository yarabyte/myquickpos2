import { describe, expect, it } from "vitest";
import { computeOrderTotals } from "@/server/domain/order-totals";

describe("computeOrderTotals", () => {
  it("décompose TTC → HT/TVA par taux et somme exacte", () => {
    const result = computeOrderTotals({
      lines: [
        { qty: 2, unitPriceTtc: 6000, vatRateBp: 1925 },
        { qty: 1, unitPriceTtc: 1000, vatRateBp: 1925 },
      ],
      discounts: [],
    });
    expect(result.totalTtc).toBe(13_000);
    expect(result.totalHt + result.totalVat).toBe(result.totalTtc);
    expect(result.byVatRate).toHaveLength(1);
    expect(result.byVatRate[0]?.vatRateBp).toBe(1925);
    expect(
      (result.byVatRate[0]?.ht ?? 0) + (result.byVatRate[0]?.vat ?? 0),
    ).toBe(13_000);
  });

  it("applique une remise d'addition avant ventilation TVA", () => {
    const result = computeOrderTotals({
      lines: [{ qty: 1, unitPriceTtc: 10_000, vatRateBp: 1925 }],
      discounts: [{ scope: "ORDER", type: "AMOUNT", value: 1000 }],
    });
    expect(result.totalTtc).toBe(9000);
    expect(result.discountTotal).toBe(1000);
    expect(result.totalHt + result.totalVat).toBe(9000);
  });

  it("applique une remise ligne", () => {
    const result = computeOrderTotals({
      lines: [
        { id: "l1", qty: 1, unitPriceTtc: 5000, vatRateBp: 1925 },
        { id: "l2", qty: 1, unitPriceTtc: 5000, vatRateBp: 1925 },
      ],
      discounts: [
        {
          scope: "LINE",
          lineId: "l1",
          type: "PERCENT",
          value: 20,
        },
      ],
    });
    expect(result.totalTtc).toBe(9000);
    expect(result.discountTotal).toBe(1000);
  });

  it("gère plusieurs taux de TVA", () => {
    const result = computeOrderTotals({
      lines: [
        { qty: 1, unitPriceTtc: 1190, vatRateBp: 1925 },
        { qty: 1, unitPriceTtc: 1000, vatRateBp: 0 },
      ],
      discounts: [],
    });
    expect(result.totalTtc).toBe(2190);
    expect(result.byVatRate).toHaveLength(2);
    expect(result.totalHt + result.totalVat).toBe(2190);
  });

  it("ignore les lignes voidées", () => {
    const result = computeOrderTotals({
      lines: [
        { qty: 1, unitPriceTtc: 5000, vatRateBp: 1925, voided: true },
        { qty: 1, unitPriceTtc: 2000, vatRateBp: 1925 },
      ],
      discounts: [],
    });
    expect(result.totalTtc).toBe(2000);
  });

  it("retourne zéro sans lignes", () => {
    const result = computeOrderTotals({ lines: [], discounts: [] });
    expect(result).toEqual({
      totalTtc: 0,
      totalHt: 0,
      totalVat: 0,
      discountTotal: 0,
      byVatRate: [],
    });
  });
});
