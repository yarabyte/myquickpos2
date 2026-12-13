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
});
