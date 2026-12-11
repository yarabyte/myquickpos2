import { describe, expect, it } from "vitest";
import { applyDiscount } from "@/server/domain/discount";

describe("applyDiscount", () => {
  it("applique un pourcentage sur une ligne", () => {
    expect(
      applyDiscount({
        baseTtc: 10_000,
        type: "PERCENT",
        value: 10,
      }),
    ).toEqual({ discountAmount: 1000, netTtc: 9000 });
  });

  it("applique un montant fixe", () => {
    expect(
      applyDiscount({
        baseTtc: 5000,
        type: "AMOUNT",
        value: 500,
      }),
    ).toEqual({ discountAmount: 500, netTtc: 4500 });
  });

  it("plafonne la remise au montant de base (jamais négatif)", () => {
    expect(
      applyDiscount({
        baseTtc: 1000,
        type: "AMOUNT",
        value: 5000,
      }),
    ).toEqual({ discountAmount: 1000, netTtc: 0 });
  });

  it("refuse un pourcentage hors bornes", () => {
    expect(() =>
      applyDiscount({ baseTtc: 1000, type: "PERCENT", value: -1 }),
    ).toThrow("INVALID_DISCOUNT");
    expect(() =>
      applyDiscount({ baseTtc: 1000, type: "PERCENT", value: 101 }),
    ).toThrow("INVALID_DISCOUNT");
  });

  it("refuse un montant de remise négatif", () => {
    expect(() =>
      applyDiscount({ baseTtc: 1000, type: "AMOUNT", value: -10 }),
    ).toThrow("INVALID_DISCOUNT");
  });

  it("arrondit le pourcentage à l'unité XAF", () => {
    expect(
      applyDiscount({
        baseTtc: 1001,
        type: "PERCENT",
        value: 15,
      }),
    ).toEqual({ discountAmount: 150, netTtc: 851 });
  });
});
