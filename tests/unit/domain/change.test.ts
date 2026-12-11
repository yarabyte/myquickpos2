import { describe, expect, it } from "vitest";
import { computeChange } from "@/server/domain/change";

describe("computeChange", () => {
  it("calcule le rendu monnaie", () => {
    expect(computeChange(14500, 20000)).toBe(5500);
  });

  it("retourne 0 si exact", () => {
    expect(computeChange(5000, 5000)).toBe(0);
  });

  it("refuse un cash insuffisant", () => {
    expect(() => computeChange(5000, 4000)).toThrow("INSUFFICIENT_CASH");
  });

  it("refuse des montants invalides", () => {
    expect(() => computeChange(-1, 1000)).toThrow("INVALID_MONEY");
    expect(() => computeChange(1000, 1.5)).toThrow("INVALID_MONEY");
  });
});
