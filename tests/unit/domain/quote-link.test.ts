import { describe, expect, it } from "vitest";
import { signQuoteLink, verifyQuoteLink } from "@/server/domain/quote-link";

const secret = "quote-link-secret-at-least-32-chars!!";

describe("quote-link", () => {
  it("signe et vérifie un lien valide", () => {
    const token = signQuoteLink("quote-1", secret, {
      now: new Date("2027-01-01T00:00:00.000Z"),
      ttlMs: 86_400_000,
    });
    expect(
      verifyQuoteLink(token, secret, new Date("2027-01-01T12:00:00.000Z")),
    ).toEqual({ ok: true, quoteId: "quote-1" });
  });

  it("refuse signature altérée et expiration", () => {
    const token = signQuoteLink("quote-1", secret, {
      now: new Date("2027-01-01T00:00:00.000Z"),
      ttlMs: 1000,
    });
    expect(verifyQuoteLink(token + "x", secret)).toEqual({
      ok: false,
      reason: "INVALID",
    });
    expect(
      verifyQuoteLink(token, secret, new Date("2027-01-02T00:00:00.000Z")),
    ).toEqual({ ok: false, reason: "EXPIRED" });
  });
});
