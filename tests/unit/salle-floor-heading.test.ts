import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { fr } from "@/i18n/fr";

describe("plan de salle tablette", () => {
  it("garde uniquement le titre Plan de salle", () => {
    const source = readFileSync(
      path.join(process.cwd(), "src/app/(salle)/salle/salle-shell.tsx"),
      "utf8",
    );
    const floorBlock = source.slice(
      source.indexOf("if (!selectedTableId || !order)"),
      source.indexOf("<TableGrid"),
    );

    expect(floorBlock).toContain("fr.salle.floorPlan");
    expect(floorBlock).not.toContain("fr.salle.pickTable");
    expect(floorBlock).not.toContain("fr.salle.orderInProgress");
    expect(floorBlock).not.toContain("fr.salle.invoiceAtCashier");
    expect(floorBlock).not.toContain("fr.salle.billRequested");
    expect(fr.salle.floorPlan).toBe("Plan de salle");
  });
});
