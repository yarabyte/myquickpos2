import { describe, expect, it } from "vitest";
import { buildClientManifest } from "@/server/domain/client-manifest";

describe("client-manifest", () => {
  it("ouvre l’espace client en standalone avec le nom du restaurant", () => {
    const manifest = buildClientManifest({
      name: "O Jamila",
      primary: "#111111",
      secondary: "#f4f4f5",
    });
    expect(manifest.start_url).toBe("/c");
    expect(manifest.scope).toBe("/c");
    expect(manifest.display).toBe("standalone");
    expect(manifest.name).toBe("O Jamila");
    expect(manifest.short_name).toBe("O Jamila");
    expect(manifest.icons.some((icon) => icon.src === "/api/icons/192")).toBe(
      true,
    );
  });
});
