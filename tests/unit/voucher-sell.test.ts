import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({
  getEnv: () => ({
    OTP_PEPPER: "x".repeat(32),
    AUTH_SECRET: "y".repeat(32),
    APP_URL: "http://localhost:3000",
  }),
}));

import { sellPrepaidVouchers } from "@/server/services/vouchers";

describe("sellPrepaidVouchers", () => {
  it("refuse une quantité invalide", async () => {
    const db = {
      product: { findFirst: vi.fn() },
      payment: { findUnique: vi.fn() },
      $transaction: vi.fn(),
    };

    await expect(
      sellPrepaidVouchers(db as never, {
        productId: "p1",
        quantity: 0,
        cashSessionId: "s1",
        actorId: "u1",
        idempotencyKey: "00000000-0000-7000-8000-000000000001",
      }),
    ).rejects.toThrow("INVALID_QTY");
    expect(db.product.findFirst).not.toHaveBeenCalled();
  });

  it("refuse un produit non buffet", async () => {
    const db = {
      product: { findFirst: vi.fn(async () => null) },
      payment: { findUnique: vi.fn() },
      $transaction: vi.fn(),
    };

    await expect(
      sellPrepaidVouchers(db as never, {
        productId: "p1",
        quantity: 2,
        cashSessionId: "s1",
        actorId: "u1",
        idempotencyKey: "00000000-0000-7000-8000-000000000002",
      }),
    ).rejects.toThrow("PRODUCT_NOT_FOUND");
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it("réutilise le ticket si la clé d'idempotence existe déjà", async () => {
    const vouchers = [{ id: "v1", publicToken: "tok" }];
    const db = {
      product: {
        findFirst: vi.fn(async () => ({
          id: "p1",
          priceTtc: 5000,
          vatRateBp: 1925,
          name: "Buffet",
          kind: "BUFFET",
          deletedAt: null,
        })),
      },
      settings: {
        findUnique: vi.fn(async () => ({ prepaidVoucherValidityDays: 90 })),
      },
      payment: {
        findUnique: vi.fn(async () => ({
          ticketId: "t1",
          idempotencyKey: "00000000-0000-7000-8000-000000000003",
        })),
      },
      voucher: {
        findMany: vi.fn(async () => vouchers),
      },
      $transaction: vi.fn(),
    };

    const result = await sellPrepaidVouchers(db as never, {
      productId: "p1",
      quantity: 2,
      cashSessionId: "s1",
      actorId: "u1",
      ownerCustomerId: "c1",
      idempotencyKey: "00000000-0000-7000-8000-000000000003",
    });

    expect(result).toEqual({
      ticketId: "t1",
      totalTtc: 10000,
      vouchers,
    });
    expect(db.$transaction).not.toHaveBeenCalled();
  });
});
