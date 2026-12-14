import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("modification de commande en caisse", () => {
  it("laisse la caisse ajouter et ajuster une commande déjà envoyée", () => {
    const source = readFileSync(
      path.join(process.cwd(), "src/app/(caisse)/caisse/caisse-shell.tsx"),
      "utf8",
    );

    expect(source).not.toContain("cannotEditSent");
    expect(source).not.toContain("orderLocked");
    expect(source).toContain("onChangeQty: changeQty");
    expect(source).toContain("onRemoveDraft: removeDraft");
    expect(source).toContain("onVoidLine:");
    expect(source).toContain("fr.caisse.workCatalog");
    expect(source).toContain("lg:grid-cols-[minmax(0,1fr)_24rem_24rem]");
  });
});
