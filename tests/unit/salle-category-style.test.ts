import { describe, expect, it } from "vitest";
import { categoryTone, categoryToneClass } from "@/lib/salle-category-style";

describe("style des catégories salle", () => {
  it("reconnaît buffets, boissons, bar et plats", () => {
    expect(categoryTone("Buffets")).toBe("buffet");
    expect(categoryTone("Boissons")).toBe("drink");
    expect(categoryTone("Soft drink")).toBe("drink");
    expect(categoryTone("Bar")).toBe("bar");
    expect(categoryTone("Plats")).toBe("food");
    expect(categoryTone("Divers")).toBe("other");
    expect(categoryTone("Barbecue")).toBe("other");
  });

  it("garde une bordure uniforme sur les tuiles produit", () => {
    for (const name of ["Buffets", "Boissons", "Bar", "Plats", "Divers"]) {
      expect(categoryToneClass(categoryTone(name)).tile).not.toMatch(
        /border-t-/,
      );
    }
  });
});
