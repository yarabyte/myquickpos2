import { describe, expect, it } from "vitest";
import {
  buildCaisseManifest,
  buildClientManifest,
  buildSalleManifest,
  buildStaffManifest,
} from "@/server/domain/client-manifest";

const branding = {
  name: "O Jamila",
  primary: "#111111",
  secondary: "#f4f4f5",
};

describe("manifests PWA", () => {
  it("ouvre l’espace client en standalone avec le nom du restaurant", () => {
    const manifest = buildClientManifest(branding);
    expect(manifest.start_url).toBe("/c");
    expect(manifest.scope).toBe("/c");
    expect(manifest.display).toBe("standalone");
    expect(manifest.name).toBe("O Jamila");
    expect(manifest.short_name).toBe("O Jamila");
    expect(manifest.icons.some((icon) => icon.src === "/api/icons/192")).toBe(
      true,
    );
  });

  it("ouvre la tablette salle sur /salle", () => {
    const manifest = buildSalleManifest(branding);
    expect(manifest.id).toBe("/salle");
    expect(manifest.start_url).toBe("/salle");
    expect(manifest.display).toBe("standalone");
  });

  it("ouvre la caisse sur /caisse", () => {
    const manifest = buildCaisseManifest(branding);
    expect(manifest.id).toBe("/caisse");
    expect(manifest.start_url).toBe("/caisse");
  });

  it("ouvre le manifeste staff sur la connexion équipe", () => {
    const manifest = buildStaffManifest(branding);
    expect(manifest.start_url).toBe("/login");
    expect(manifest.scope).toBe("/");
  });
});
