import { describe, expect, it } from "vitest";
import {
  generateOpaqueToken,
  hashToken,
  tokenMatches,
} from "@/server/domain/voucher-token";

describe("jetons bons opaques", () => {
  it("génère ≥ 128 bits et vérifie le hash", () => {
    const token = generateOpaqueToken();
    expect(Buffer.from(token, "base64url").length).toBeGreaterThanOrEqual(16);
    const pepper = "pepper-at-least-32-characters-long!!";
    const hashed = hashToken(token, pepper);
    expect(tokenMatches(token, hashed, pepper)).toBe(true);
    expect(tokenMatches("other", hashed, pepper)).toBe(false);
  });
});
