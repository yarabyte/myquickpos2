import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({
  getEnv: () => ({
    OTP_PEPPER: "x".repeat(32),
    AUTH_SECRET: "y".repeat(32),
    APP_URL: "http://localhost:3000",
  }),
}));

import {
  getCustomerAdminDetail,
  listCustomers,
} from "@/server/services/customers";

function customer(overrides: Record<string, unknown> = {}) {
  return {
    id: "c1",
    customerNumber: "MQ-0001",
    firstName: "Ada",
    lastName: "Ngo",
    phone: "+237690000001",
    tags: ["vip"],
    birthDay: 12,
    birthMonth: 3,
    source: "SELF_SIGNUP",
    loyaltyConsentAt: new Date("2026-01-02T10:00:00.000Z"),
    marketingConsentAt: null,
    createdAt: new Date("2026-01-01T08:00:00.000Z"),
    anonymizedAt: null,
    deletedAt: null,
    ...overrides,
  };
}

describe("getCustomerAdminDetail", () => {
  it("refuse un client introuvable ou anonymisé", async () => {
    const db = {
      customer: { findFirst: vi.fn(async () => null) },
    };
    await expect(
      getCustomerAdminDetail(db as never, "missing"),
    ).rejects.toThrow("NOT_FOUND");
  });

  it("agrège identité, fidélité, bons et dernière visite", async () => {
    const lastVisit = new Date("2026-12-10T18:30:00.000Z");
    const db = {
      customer: {
        findFirst: vi.fn(async () => customer()),
      },
      consent: {
        findMany: vi.fn(async () => [
          {
            type: "LOYALTY",
            granted: true,
            at: new Date("2026-01-02T10:00:00.000Z"),
            version: "1.0",
          },
        ]),
      },
      loyaltyRule: {
        findFirst: vi.fn(async () => ({
          version: 1,
          x: 10,
          y: 1,
          eligibleProductIds: ["p1"],
          rewardValidityDays: 30,
          countMode: "PER_COVER",
          countVouchers: false,
        })),
      },
      loyaltyLedger: {
        findMany: vi.fn(async () => [
          { delta: 4, reason: "PURCHASE", ruleVersion: 1, ticketId: "t1" },
        ]),
      },
      voucher: {
        findMany: vi.fn(async () => [
          {
            id: "v1",
            kind: "LOYALTY_REWARD",
            status: "ACTIVE",
            publicToken: "secret-token",
            displayCode: "ABCD-1234",
            expiresAt: new Date("2026-12-31T00:00:00.000Z"),
            transferredOnce: false,
            redeemedTicketId: null,
            redeemedAt: null,
            product: { name: "Buffet soir" },
          },
        ]),
      },
      order: {
        findMany: vi.fn(async () => [
          {
            id: "o1",
            outlet: "SALLE",
            covers: 2,
            createdAt: new Date("2026-12-10T17:00:00.000Z"),
            ticket: {
              fiscalNumber: 42,
              totalTtc: 12000,
              createdAt: lastVisit,
            },
          },
        ]),
        count: vi.fn(async () => 3),
      },
    };

    const detail = await getCustomerAdminDetail(db as never, "c1");

    expect(detail.id).toBe("c1");
    expect(detail.phoneMasked).not.toBe(detail.phone);
    expect(detail.phoneMasked).toContain("237");
    expect(detail.loyalty.balance).toBe(4);
    expect(detail.loyalty.towardNext).toBe(4);
    expect(detail.loyalty.needed).toBe(10);
    expect(detail.lastVisitAt).toEqual(lastVisit);
    expect(detail.visitCount).toBe(3);
    expect(detail.vouchers).toHaveLength(1);
    expect(detail.vouchers[0]?.displayCode).toBe("ABCD-1234");
    expect(detail.vouchers[0]).not.toHaveProperty("publicToken");
    expect(detail.visits[0]?.fiscalNumber).toBe(42);
    expect(detail.loyaltyConsent).toBe(true);
    expect(detail.marketingConsent).toBe(false);
  });

  it("affiche l’identité même si les bons ou visites échouent", async () => {
    const db = {
      customer: {
        findFirst: vi.fn(async () => customer()),
      },
      consent: {
        findMany: vi.fn(async () => []),
      },
      loyaltyRule: {
        findFirst: vi.fn(async () => null),
      },
      loyaltyLedger: {
        findMany: vi.fn(async () => []),
      },
      voucher: {
        findMany: vi.fn(async () => {
          throw new Error("VOUCHER_QUERY_FAILED");
        }),
      },
      order: {
        findMany: vi.fn(async () => {
          throw new Error("VISIT_QUERY_FAILED");
        }),
        count: vi.fn(async () => {
          throw new Error("VISIT_QUERY_FAILED");
        }),
      },
    };

    const detail = await getCustomerAdminDetail(db as never, "c1");
    expect(detail.id).toBe("c1");
    expect(detail.firstName).toBe("Ada");
    expect(detail.vouchers).toEqual([]);
    expect(detail.visits).toEqual([]);
    expect(detail.visitCount).toBe(0);
  });
});

describe("listCustomers", () => {
  it("ajoute dernière visite, fidélité et bons actifs", async () => {
    const lastVisit = new Date("2026-11-01T12:00:00.000Z");
    const db = {
      customer: {
        findMany: vi.fn(async () => [customer()]),
        count: vi.fn(async () => 1),
      },
      order: {
        findMany: vi.fn(async () => [
          {
            customerId: "c1",
            ticket: { createdAt: lastVisit },
          },
        ]),
      },
      loyaltyLedger: {
        groupBy: vi.fn(async () => [{ customerId: "c1", _sum: { delta: 7 } }]),
      },
      voucher: {
        findMany: vi.fn(async () => [
          {
            ownerCustomerId: "c1",
            status: "ACTIVE",
            expiresAt: new Date("2027-01-01T00:00:00.000Z"),
            transferredOnce: false,
          },
        ]),
      },
    };

    const res = await listCustomers(db as never, { take: 20, skip: 0 });
    expect(res.total).toBe(1);
    expect(res.items[0]?.lastVisitAt).toEqual(lastVisit);
    expect(res.items[0]?.loyaltyBalance).toBe(7);
    expect(res.items[0]?.activeVoucherCount).toBe(1);
    expect(res.items[0]).not.toHaveProperty("phone");
  });
});
