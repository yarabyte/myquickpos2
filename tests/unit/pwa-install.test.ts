import { describe, expect, it } from "vitest";
import { detectInstallPlatform, isStandaloneDisplay } from "@/lib/pwa-install";

describe("pwa install", () => {
  it("détecte un affichage déjà installé", () => {
    expect(
      isStandaloneDisplay({
        matchMediaStandalone: true,
        navigatorStandalone: false,
      }),
    ).toBe(true);
    expect(
      isStandaloneDisplay({
        matchMediaStandalone: false,
        navigatorStandalone: true,
      }),
    ).toBe(true);
    expect(
      isStandaloneDisplay({
        matchMediaStandalone: false,
        navigatorStandalone: false,
      }),
    ).toBe(false);
  });

  it("distingue iPhone, Android et le reste", () => {
    expect(
      detectInstallPlatform(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)",
      ),
    ).toBe("ios");
    expect(
      detectInstallPlatform(
        "Mozilla/5.0 (Linux; Android 14; Pixel 7) Chrome/120.0.0.0 Mobile",
      ),
    ).toBe("android");
    expect(
      detectInstallPlatform("Mozilla/5.0 (Macintosh; Intel Mac OS X)"),
    ).toBe("other");
  });
});
