import { describe, expect, it } from "vitest";
import { maskPhoneDisplay } from "@/lib/phone";

describe("maskPhoneDisplay", () => {
  it("masque un numéro camerounais hors fiche", () => {
    const masked = maskPhoneDisplay("+237690001234");
    expect(masked.includes("690001234")).toBe(false);
    expect(masked).toMatch(/\+\d+/);
    expect(masked).toContain("••");
  });
});
