import { describe, expect, it } from "vitest";
import * as fc from "fast-check";

/** Placeholder domaine — remplacé dans les lots métier. */
function addXaf(a: number, b: number): number {
  if (!Number.isInteger(a) || !Number.isInteger(b)) {
    throw new Error("Money must be integer XAF");
  }
  return a + b;
}

describe("exemple domaine (fast-check)", () => {
  it("addXaf est commutative sur les entiers", () => {
    fc.assert(
      fc.property(fc.integer(), fc.integer(), (a, b) => {
        expect(addXaf(a, b)).toBe(addXaf(b, a));
      }),
    );
  });

  it("refuse les floats", () => {
    expect(() => addXaf(1.5, 2)).toThrow(/integer/);
  });
});
