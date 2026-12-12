import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

describe("Tailwind production CSS", () => {
  it("déclare le plugin PostCSS requis par next build --webpack", () => {
    const config = readFileSync(
      join(process.cwd(), "postcss.config.mjs"),
      "utf8",
    );
    expect(config).toContain("@tailwindcss/postcss");
  });
});
