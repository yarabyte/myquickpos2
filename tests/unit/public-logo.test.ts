import { describe, expect, it } from "vitest";
import { publicLogoUrl } from "@/lib/public-logo";

describe("publicLogoUrl", () => {
  it("accepte un logo local au nom sûr", () => {
    expect(publicLogoUrl("/uploads/logo-abcdef0123456789.webp")).toBe(
      "/uploads/logo-abcdef0123456789.webp",
    );
  });

  it("refuse un chemin hors uploads ou un nom dangereux", () => {
    expect(publicLogoUrl("https://evil.example/logo.webp")).toBeNull();
    expect(publicLogoUrl("/uploads/../secret.webp")).toBeNull();
    expect(publicLogoUrl("/uploads/logo.png")).toBeNull();
    expect(publicLogoUrl(null)).toBeNull();
  });
});
