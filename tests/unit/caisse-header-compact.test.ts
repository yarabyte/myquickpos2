import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("en-tête caisse compact", () => {
  it("retire les infos secondaires du bandeau de session", () => {
    const source = readFileSync(
      path.join(process.cwd(), "src/app/(caisse)/caisse/caisse-shell.tsx"),
      "utf8",
    );
    const header = source.slice(
      source.indexOf("if (!order) {"),
      source.indexOf('role="tablist"'),
    );

    expect(header).toContain("fr.caisse.title");
    expect(header).toContain("fr.caisse.totalCollected");
    expect(header).toContain("fr.caisse.cashBalance");
    expect(header).toContain("showInstall={false}");
    expect(header).not.toContain("fr.caisse.sessionOpen");
    expect(header).not.toContain("fr.caisse.openingFloat");
    expect(header).not.toContain("fr.caisse.selectOrCreate");
  });
});
