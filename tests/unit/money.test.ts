import { describe, expect, it } from "vitest";
import {
  assertMoney,
  formatMoney,
  isMoney,
  sumMoney,
  type Money,
} from "@/lib/money";

describe("money", () => {
  it("accepte les entiers non négatifs", () => {
    expect(isMoney(0)).toBe(true);
    expect(isMoney(1500)).toBe(true);
    expect(isMoney(-1)).toBe(false);
    expect(isMoney(1.5)).toBe(false);
    expect(isMoney(Number.NaN)).toBe(false);
  });

  it("assertMoney lève sur valeur invalide", () => {
    expect(() => assertMoney(100)).not.toThrow();
    expect(() => assertMoney(-5)).toThrow("INVALID_MONEY");
  });

  it("formate en XAF avec espaces insécables", () => {
    expect(formatMoney(0)).toBe("0 XAF");
    expect(formatMoney(1500)).toBe("1\u00a0500 XAF");
    expect(formatMoney(14500)).toBe("14\u00a0500 XAF");
  });

  it("somme sans float", () => {
    const parts: Money[] = [1000, 2500, 50];
    expect(sumMoney(parts)).toBe(3550);
  });
});
