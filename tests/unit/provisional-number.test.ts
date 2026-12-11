import { describe, expect, it } from "vitest";
import {
  formatProvisionalNumber,
  parseProvisionalNumber,
} from "@/offline/provisional-number";

describe("numéro provisoire", () => {
  it("formate T-station-seq", () => {
    expect(formatProvisionalNumber("POS", 7)).toBe("T-POS-0007");
  });

  it("assainit le code poste", () => {
    expect(formatProvisionalNumber("Caisse #1!", 1)).toBe("T-Caisse1-0001");
  });

  it("parse un numéro valide", () => {
    expect(parseProvisionalNumber("T-C1-0042")).toEqual({
      station: "C1",
      seq: 42,
    });
  });

  it("refuse un format invalide", () => {
    expect(parseProvisionalNumber("FAC-1")).toBeNull();
  });
});
