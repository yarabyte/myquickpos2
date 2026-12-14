import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ALLOWED_LAYOUT_EXPORTS = new Set([
  "default",
  "metadata",
  "generateMetadata",
  "viewport",
  "generateViewport",
  "dynamic",
  "dynamicParams",
  "revalidate",
  "fetchCache",
  "runtime",
  "preferredRegion",
  "maxDuration",
  "experimental_ppr",
]);

function collectLayouts(dir: string): string[] {
  const entries = readdirSync(dir);
  const files: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      files.push(...collectLayouts(full));
      continue;
    }
    if (entry === "layout.tsx" || entry === "layout.ts") {
      files.push(full);
    }
  }
  return files;
}

function exportedNames(source: string): string[] {
  const names: string[] = [];
  const pattern =
    /export\s+(?:async\s+)?(?:function|const|let|class)\s+([A-Za-z0-9_]+)/g;
  for (const match of source.matchAll(pattern)) {
    const name = match[1];
    if (name) names.push(name);
  }
  if (/export\s+default\s+/.test(source)) {
    names.push("default");
  }
  return names;
}

describe("exports des layouts Next.js", () => {
  it("n’autorise que les exports reconnus par le build", () => {
    const layouts = collectLayouts(path.join(process.cwd(), "src/app"));
    expect(layouts.length).toBeGreaterThan(0);

    for (const file of layouts) {
      const source = readFileSync(file, "utf8");
      const extras = exportedNames(source).filter(
        (name) => !ALLOWED_LAYOUT_EXPORTS.has(name),
      );
      expect(extras, file).toEqual([]);
    }
  });
});
