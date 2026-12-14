import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("page admin paramètres", () => {
  it("ne charge que les champs affichés, sans les octets du logo", () => {
    const source = readFileSync(
      path.join(process.cwd(), "src/app/(admin)/admin/settings/page.tsx"),
      "utf8",
    );

    expect(source).toContain("select:");
    expect(source).toContain("name: true");
    expect(source).toContain("logoUrl: true");
    expect(source).toContain("vatRateBps: true");
    expect(source).not.toContain("logoBytes");
    expect(source).not.toContain("logoMonoBytes");
  });
});
