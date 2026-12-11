import { describe, expect, it } from "vitest";
import { openSecret, sealSecret } from "@/lib/secret-box";

describe("secret-box", () => {
  const secret = "a".repeat(32);

  it("chiffre et déchiffre un secret", () => {
    const sealed = sealSecret("session-api-key-xyz", secret);
    expect(sealed).not.toContain("session-api-key");
    expect(openSecret(sealed, secret)).toBe("session-api-key-xyz");
  });

  it("refuse une mauvaise clé", () => {
    const sealed = sealSecret("payload", secret);
    expect(() => openSecret(sealed, "b".repeat(32))).toThrow();
  });

  it("refuse un blob tronqué", () => {
    expect(() => openSecret("YWJj", secret)).toThrow("INVALID_SEALED_SECRET");
  });
});
