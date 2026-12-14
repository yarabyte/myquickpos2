import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("démarrage production Coolify", () => {
  it("lance le worker WhatsApp avec le serveur Next", () => {
    const nixpacks = readFileSync("nixpacks.toml", "utf8");
    const start = readFileSync("scripts/start-prod.sh", "utf8");

    expect(nixpacks).toContain('cmd = "sh scripts/start-prod.sh"');
    expect(start).toContain("pnpm worker &");
    expect(start).toContain("node .next/standalone/server.js");
    expect(start).toContain("HOSTNAME=0.0.0.0");
  });

  it("applique les migrations Prisma avant de démarrer le serveur", () => {
    const start = readFileSync("scripts/start-prod.sh", "utf8");
    const migrateAt = start.indexOf("prisma migrate deploy");
    const workerAt = start.indexOf("pnpm worker &");

    expect(migrateAt).toBeGreaterThanOrEqual(0);
    expect(workerAt).toBeGreaterThan(migrateAt);

    const pkg = readFileSync("package.json", "utf8");
    expect(pkg).toContain("prisma migrate deploy");
  });
});
