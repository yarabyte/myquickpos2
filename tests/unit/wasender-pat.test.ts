import { describe, expect, it } from "vitest";
import { validateWasenderPat } from "@/server/services/wasender-session";

describe("validateWasenderPat", () => {
  it.each([
    ["", "anything", "PAT_MISSING"],
    ["   ", "", "PAT_MISSING"],
    ["42|session-secret", "42|session-secret", "PAT_IS_SESSION_KEY"],
    ["99|other-key", "wasender-test-key", "PAT_IS_SESSION_KEY"],
    ["hex-or-opaque-pat-token", "42|session-secret", "ok"],
    ["hex-or-opaque-pat-token", "", "ok"],
  ] as const)("pat=%j apiKey=%j → %s", (pat, apiKey, expected) => {
    expect(validateWasenderPat(pat, apiKey)).toBe(expected);
  });
});
