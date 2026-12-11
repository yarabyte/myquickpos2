import { describe, expect, it } from "vitest";
import {
  contrastRatio,
  hexToOklch,
  meetsWcagAa,
  pickForeground,
} from "@/server/domain/branding";

describe("contraste branding", () => {
  it("calcule un ratio élevé noir/blanc", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeGreaterThan(20);
  });

  it("refuse un contraste insuffisant WCAG AA", () => {
    expect(meetsWcagAa("#777777", "#888888")).toBe(false);
    expect(meetsWcagAa("#000000", "#ffffff")).toBe(true);
  });

  it("choisit noir ou blanc selon le fond", () => {
    expect(pickForeground("#ffffff")).toBe("#000000");
    expect(pickForeground("#111111")).toBe("#ffffff");
  });

  it("convertit une couleur en OKLCH", () => {
    expect(hexToOklch("#ff0000")).toMatch(/^oklch\(/);
  });

  it("refuse un hex invalide", () => {
    expect(() => hexToOklch("#gg0000")).toThrow(/invalide/i);
  });
});
