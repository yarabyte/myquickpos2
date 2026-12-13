import { describe, expect, it } from "vitest";
import { TABLET_IDLE_LOCK_MS, isIdleExpired } from "@/server/domain/idle-lock";

describe("idle-lock tablette", () => {
  it("verrouille après 1 minute d’inactivité", () => {
    expect(TABLET_IDLE_LOCK_MS).toBe(60_000);
    expect(isIdleExpired(0, 59_999)).toBe(false);
    expect(isIdleExpired(0, 60_000)).toBe(true);
  });

  it("ignore un délai invalide", () => {
    expect(isIdleExpired(0, 120_000, 500)).toBe(false);
  });
});
