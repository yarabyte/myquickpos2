import { describe, expect, it } from "vitest";
import {
  PIN_LOCK_MS,
  PIN_MAX_FAILURES,
  isPinFormatValid,
  isPinLocked,
  nextPinFailureState,
  resetPinFailureState,
} from "@/server/domain/pin";

describe("domaine PIN", () => {
  it("accepte exactement 4 chiffres", () => {
    expect(isPinFormatValid("1234")).toBe(true);
    expect(isPinFormatValid("12345")).toBe(false);
    expect(isPinFormatValid("123456")).toBe(false);
    expect(isPinFormatValid("123")).toBe(false);
    expect(isPinFormatValid("12ab")).toBe(false);
  });

  it("verrouille après 5 échecs", () => {
    let state = { failedPinCount: 0, lockedUntil: null as Date | null };
    for (let i = 0; i < PIN_MAX_FAILURES - 1; i += 1) {
      state = nextPinFailureState(state, new Date("2026-03-09T12:00:00Z"));
      expect(state.lockedUntil).toBeNull();
    }
    state = nextPinFailureState(state, new Date("2026-03-09T12:00:00Z"));
    expect(state.failedPinCount).toBe(PIN_MAX_FAILURES);
    expect(state.lockedUntil).not.toBeNull();
    if (!state.lockedUntil) {
      throw new Error("expected lock");
    }
    expect(state.lockedUntil.getTime()).toBe(
      new Date("2026-03-09T12:00:00Z").getTime() + PIN_LOCK_MS,
    );
  });

  it("reset les échecs après succès", () => {
    expect(resetPinFailureState()).toEqual({
      failedPinCount: 0,
      lockedUntil: null,
    });
  });

  it("détecte un verrouillage actif", () => {
    const until = new Date("2026-03-09T12:05:00Z");
    expect(isPinLocked(until, new Date("2026-03-09T12:00:00Z"))).toBe(true);
    expect(isPinLocked(until, new Date("2026-03-09T12:06:00Z"))).toBe(false);
    expect(isPinLocked(null)).toBe(false);
  });
});
