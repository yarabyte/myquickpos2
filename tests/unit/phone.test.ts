import { describe, expect, it } from "vitest";
import { maskPhone, normalizePhone } from "@/lib/phone";

describe("phone", () => {
  it("normalise un numéro camerounais local vers E.164", () => {
    expect(normalizePhone("690000000")).toBe("+237690000000");
    expect(normalizePhone("+237690000000")).toBe("+237690000000");
  });

  it("refuse un numéro invalide", () => {
    expect(normalizePhone("123")).toBeNull();
  });

  it("masque partiellement", () => {
    expect(maskPhone("+237690000000")).toBe("+237…00");
    expect(maskPhone("12")).toBe("****");
  });
});
