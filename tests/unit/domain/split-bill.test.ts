import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { splitBill } from "@/server/domain/split-bill";

describe("splitBill", () => {
  it("répartit en parts égales avec reste sur les premières parts", () => {
    expect(splitBill({ mode: "EQUAL", totalTtc: 1000, parts: 3 })).toEqual([
      334, 333, 333,
    ]);
  });

  it("partage par articles", () => {
    expect(
      splitBill({
        mode: "BY_ITEM",
        totalTtc: 6000,
        groups: [
          { label: "A", amountTtc: 4000 },
          { label: "B", amountTtc: 2000 },
        ],
      }),
    ).toEqual([
      { label: "A", amountTtc: 4000 },
      { label: "B", amountTtc: 2000 },
    ]);
  });

  it("accepte des montants libres qui couvrent le total", () => {
    expect(
      splitBill({
        mode: "FREE",
        totalTtc: 10000,
        amounts: [3000, 7000],
      }),
    ).toEqual([3000, 7000]);
  });

  it("refuse un partage libre incohérent", () => {
    expect(() =>
      splitBill({
        mode: "FREE",
        totalTtc: 10000,
        amounts: [3000, 6000],
      }),
    ).toThrow("SPLIT_MISMATCH");
  });

  it("propriété : somme des parts égales = total", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 500_000 }),
        fc.integer({ min: 1, max: 20 }),
        (total, parts) => {
          const shares = splitBill({ mode: "EQUAL", totalTtc: total, parts });
          expect(shares.reduce((a, b) => a + b, 0)).toBe(total);
          expect(shares).toHaveLength(parts);
        },
      ),
      { numRuns: 100 },
    );
  });

  it("propriété : somme BY_ITEM = total des groupes", () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            label: fc.string({ minLength: 1, maxLength: 8 }),
            amountTtc: fc.integer({ min: 0, max: 50_000 }),
          }),
          { minLength: 1, maxLength: 10 },
        ),
        (groups) => {
          const total = groups.reduce((s, g) => s + g.amountTtc, 0);
          const result = splitBill({
            mode: "BY_ITEM",
            totalTtc: total,
            groups,
          });
          expect(result.reduce((s, g) => s + g.amountTtc, 0)).toBe(total);
        },
      ),
      { numRuns: 50 },
    );
  });
});
