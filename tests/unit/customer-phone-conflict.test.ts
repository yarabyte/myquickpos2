import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({
  getEnv: () => ({
    OTP_PEPPER: "x".repeat(32),
    AUTH_SECRET: "y".repeat(32),
    APP_URL: "http://localhost:3000",
  }),
}));

vi.mock("@/server/domain/customer-qr", () => ({
  signCustomerQr: () => "qr-token",
}));

import { createCustomerWithUser } from "@/server/services/customers";

describe("création client — conflit téléphone", () => {
  it("refuse un numéro déjà utilisé par un staff", async () => {
    const db = {
      customer: {
        findFirst: vi.fn(async () => null),
      },
      user: {
        findFirst: vi.fn(async () => ({ id: "u1", role: "ADMIN" })),
      },
      settings: { findUnique: vi.fn() },
      $transaction: vi.fn(),
    };

    await expect(
      createCustomerWithUser(db as never, {
        phone: "+237695606060",
        firstName: "Christiane",
        lastName: "KAMPE",
        loyaltyConsent: false,
        marketingConsent: false,
      }),
    ).rejects.toThrow("PHONE_STAFF");
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it("refuse un numéro déjà client", async () => {
    const db = {
      customer: {
        findFirst: vi.fn(async () => ({
          id: "c1",
          anonymizedAt: null,
        })),
      },
      user: { findFirst: vi.fn() },
      $transaction: vi.fn(),
    };

    await expect(
      createCustomerWithUser(db as never, {
        phone: "+237690000010",
        firstName: "A",
        lastName: "B",
        loyaltyConsent: false,
        marketingConsent: false,
      }),
    ).rejects.toThrow("PHONE_TAKEN");
  });
});
