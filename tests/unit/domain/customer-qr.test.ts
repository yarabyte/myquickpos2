import { describe, expect, it } from "vitest";
import { signCustomerQr, verifyCustomerQr } from "@/server/domain/customer-qr";

describe("QR client HMAC", () => {
  const secret = "test-secret-at-least-32-characters!!";

  it("signe et vérifie un jeton opaque", () => {
    const token = signCustomerQr("cust_1", secret, {
      now: new Date("2026-03-09T12:00:00Z"),
      ttlMs: 60_000,
    });
    expect(token.startsWith("mq1.")).toBe(true);
    expect(token.includes("+237")).toBe(false);

    const result = verifyCustomerQr(
      token,
      secret,
      new Date("2026-03-09T12:00:30Z"),
    );
    expect(result).toEqual({ ok: true, customerId: "cust_1" });
  });

  it("refuse une signature altérée", () => {
    const token = signCustomerQr("cust_1", secret);
    const tampered = `${token.slice(0, -4)}xxxx`;
    expect(verifyCustomerQr(tampered, secret)).toEqual({
      ok: false,
      reason: "INVALID",
    });
  });

  it("refuse un jeton expiré", () => {
    const token = signCustomerQr("cust_1", secret, {
      now: new Date("2026-03-09T12:00:00Z"),
      ttlMs: 1_000,
    });
    expect(
      verifyCustomerQr(token, secret, new Date("2026-03-09T12:00:02Z")),
    ).toEqual({ ok: false, reason: "EXPIRED" });
  });
});
