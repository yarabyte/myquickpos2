import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { v7 as uuidv7 } from "uuid";
import { resetEnvCache } from "@/lib/env";
import { createCategory, createProduct } from "@/server/services/catalog";
import {
  getCustomerAdminDetail,
  listCustomers,
} from "@/server/services/customers";
import {
  getTestDatabase,
  resetPosTables,
  type TestDatabase,
} from "../helpers/db";
import { validEnvFixture } from "../helpers/env";

describe("fiche client admin", () => {
  let db: TestDatabase;
  let waiterId: string;
  let productId: string;

  beforeAll(async () => {
    for (const [k, v] of Object.entries(validEnvFixture())) {
      process.env[k] = v;
    }
    resetEnvCache();
    db = await getTestDatabase();
  }, 180_000);

  afterAll(async () => {
    await db.stop();
  });

  beforeEach(async () => {
    const p = db.prisma;
    await resetPosTables(p);
    await p.loyaltyRule.deleteMany();
    await p.consent.deleteMany();
    await p.customer.deleteMany();
    await p.user.deleteMany();

    const waiter = await p.user.create({
      data: {
        phone: "+237600000011",
        firstName: "Serveuse",
        lastName: "Test",
        role: "WAITER",
      },
    });
    waiterId = waiter.id;
    const cat = await createCategory(p, { name: "Buffets" });
    const product = await createProduct(p, {
      categoryId: cat.id,
      name: "Buffet soir",
      priceTtc: 6000,
      kind: "BUFFET",
    });
    productId = product.id;
  });

  it("retourne fidélité, bons et dernière visite", async () => {
    const p = db.prisma;
    const customer = await p.customer.create({
      data: {
        phone: "+237690000111",
        firstName: "Ada",
        lastName: "Ngo",
        customerNumber: "MQ-0111",
        loyaltyConsentAt: new Date("2026-01-02T10:00:00.000Z"),
      },
    });
    await p.loyaltyRule.create({
      data: {
        version: 1,
        x: 10,
        y: 1,
        eligibleProductIds: [productId],
        rewardValidityDays: 30,
      },
    });
    await p.loyaltyLedger.create({
      data: {
        customerId: customer.id,
        delta: 4,
        reason: "PURCHASE",
        ruleVersion: 1,
      },
    });
    await p.voucher.create({
      data: {
        codeHash: "hash-admin-detail",
        publicToken: "token-admin-detail-should-not-leak",
        displayCode: "ADMN-0001",
        kind: "LOYALTY_REWARD",
        productId,
        status: "ACTIVE",
        ownerCustomerId: customer.id,
        expiresAt: new Date("2027-01-01T00:00:00.000Z"),
      },
    });

    const session = await p.cashSession.create({
      data: { openedBy: waiterId, openingFloat: 0 },
    });
    const older = new Date("2026-11-01T12:00:00.000Z");
    const newer = new Date("2026-12-10T18:30:00.000Z");
    for (const [index, at] of [older, newer].entries()) {
      const orderId = uuidv7();
      await p.order.create({
        data: {
          id: orderId,
          outlet: "SALLE",
          waiterId,
          customerId: customer.id,
          status: "PAID",
        },
      });
      await p.ticket.create({
        data: {
          fiscalNumber: index + 1,
          orderId,
          cashSessionId: session.id,
          totalHt: 5000,
          totalVat: 1000,
          totalTtc: 6000,
          vatBreakdown: {},
          createdAt: at,
        },
      });
    }

    const detail = await getCustomerAdminDetail(p, customer.id);
    expect(detail.loyalty.balance).toBe(4);
    expect(detail.visitCount).toBe(2);
    expect(detail.lastVisitAt?.toISOString()).toBe(newer.toISOString());
    expect(detail.vouchers[0]?.displayCode).toBe("ADMN-0001");
    expect(detail.vouchers[0]).not.toHaveProperty("publicToken");

    const list = await listCustomers(p, { take: 20, skip: 0 });
    const row = list.items.find((item) => item.id === customer.id);
    expect(row?.lastVisitAt?.toISOString()).toBe(newer.toISOString());
    expect(row?.loyaltyBalance).toBe(4);
    expect(row?.activeVoucherCount).toBe(1);
  });

  it("refuse un client anonymisé", async () => {
    const customer = await db.prisma.customer.create({
      data: {
        phone: "anon-c1",
        anonymizedAt: new Date(),
        deletedAt: new Date(),
      },
    });
    await expect(
      getCustomerAdminDetail(db.prisma, customer.id),
    ).rejects.toThrow("NOT_FOUND");
  });
});
