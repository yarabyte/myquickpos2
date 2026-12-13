import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getEnv, resetEnvCache } from "@/lib/env";
import { generateOpaqueToken, hashToken } from "@/server/domain/voucher-token";
import { redeemVoucherInTx } from "@/server/services/vouchers";
import {
  acceptVoucherGift,
  claimPendingGiftForStaffRedeem,
  resolveVoucherPublic,
} from "@/server/services/vouchers";
import { getTestDatabase, type TestDatabase } from "../helpers/db";
import { validEnvFixture } from "../helpers/env";

describe("concurrence bons", () => {
  let db: TestDatabase;

  beforeAll(async () => {
    for (const [k, v] of Object.entries(validEnvFixture())) {
      process.env[k] = v;
    }
    resetEnvCache();
    getEnv();
    db = await getTestDatabase();
  }, 180_000);

  afterAll(async () => {
    await db?.stop();
  });

  beforeEach(async () => {
    await db.prisma.payment.deleteMany();
    await db.prisma.voucherTransfer.deleteMany();
    await db.prisma.voucher.deleteMany();
    await db.prisma.orderLine.deleteMany();
    await db.prisma.ticket.deleteMany().catch(() => undefined);
    await db.prisma.order.deleteMany();
    await db.prisma.productOption.deleteMany();
    await db.prisma.product.deleteMany();
    await db.prisma.category.deleteMany();
    await db.prisma.customer.deleteMany();
  });

  it("deux utilisations simultanées du même bon → une seule réussit", async () => {
    const cat = await db.prisma.category.create({
      data: { name: "Buffets" },
    });
    const product = await db.prisma.product.create({
      data: {
        categoryId: cat.id,
        name: "Buffet midi",
        priceTtc: 5000,
        kind: "BUFFET",
      },
    });
    const token = generateOpaqueToken();
    const voucher = await db.prisma.voucher.create({
      data: {
        publicToken: token,
        displayCode: "TEST-AAAA",
        codeHash: hashToken(generateOpaqueToken(), getEnv().OTP_PEPPER),
        kind: "PREPAID",
        productId: product.id,
        status: "ACTIVE",
        priceTtcSnapshot: 5000,
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    });

    const results = await Promise.allSettled([
      db.prisma.$transaction((tx) => redeemVoucherInTx(tx, token, "ticket-a")),
      db.prisma.$transaction((tx) => redeemVoucherInTx(tx, token, "ticket-b")),
    ]);

    const ok = results.filter((r) => r.status === "fulfilled");
    const fail = results.filter((r) => r.status === "rejected");
    expect(ok.length).toBe(1);
    expect(fail.length).toBe(1);

    const updated = await db.prisma.voucher.findUniqueOrThrow({
      where: { id: voucher.id },
    });
    expect(updated.status).toBe("REDEEMED");
  });

  it("acceptation cadeau par un autre numéro → refus", async () => {
    const cat = await db.prisma.category.create({ data: { name: "B" } });
    const product = await db.prisma.product.create({
      data: {
        categoryId: cat.id,
        name: "Buffet",
        priceTtc: 5000,
        kind: "BUFFET",
      },
    });
    const from = await db.prisma.customer.create({
      data: {
        phone: "+237690000001",
        firstName: "A",
        lastName: "A",
        customerNumber: "MQ-00001",
      },
    });
    const to = await db.prisma.customer.create({
      data: {
        phone: "+237690000002",
        firstName: "B",
        lastName: "B",
        customerNumber: "MQ-00002",
      },
    });
    const other = await db.prisma.customer.create({
      data: {
        phone: "+237690000003",
        firstName: "C",
        lastName: "C",
        customerNumber: "MQ-00003",
      },
    });
    const voucher = await db.prisma.voucher.create({
      data: {
        publicToken: generateOpaqueToken(),
        displayCode: "TEST-BBBB",
        codeHash: hashToken(generateOpaqueToken(), getEnv().OTP_PEPPER),
        kind: "LOYALTY_REWARD",
        productId: product.id,
        status: "TRANSFER_PENDING",
        ownerCustomerId: from.id,
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    });
    const raw = generateOpaqueToken();
    await db.prisma.voucherTransfer.create({
      data: {
        voucherId: voucher.id,
        fromCustomerId: from.id,
        toPhone: to.phone,
        tokenHash: hashToken(raw, getEnv().OTP_PEPPER),
        status: "PENDING",
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    });

    await expect(
      acceptVoucherGift(db.prisma, {
        rawToken: raw,
        acceptorCustomerId: other.id,
        acceptorPhone: other.phone,
      }),
    ).rejects.toThrow("PHONE_MISMATCH");
  });

  it("en salle, le code d’un cadeau en attente devient utilisable", async () => {
    const cat = await db.prisma.category.create({ data: { name: "B" } });
    const product = await db.prisma.product.create({
      data: {
        categoryId: cat.id,
        name: "Buffet",
        priceTtc: 5000,
        kind: "BUFFET",
      },
    });
    const from = await db.prisma.customer.create({
      data: {
        phone: "+237690000011",
        firstName: "A",
        lastName: "A",
        customerNumber: "MQ-00011",
      },
    });
    const to = await db.prisma.customer.create({
      data: {
        phone: "+237690000012",
        firstName: "B",
        lastName: "B",
        customerNumber: "MQ-00012",
      },
    });
    const voucher = await db.prisma.voucher.create({
      data: {
        publicToken: generateOpaqueToken(),
        displayCode: "GIFT-TEST",
        codeHash: hashToken(generateOpaqueToken(), getEnv().OTP_PEPPER),
        kind: "PREPAID",
        productId: product.id,
        status: "TRANSFER_PENDING",
        ownerCustomerId: from.id,
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    });
    await db.prisma.voucherTransfer.create({
      data: {
        voucherId: voucher.id,
        fromCustomerId: from.id,
        toPhone: to.phone,
        tokenHash: hashToken(generateOpaqueToken(), getEnv().OTP_PEPPER),
        status: "PENDING",
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    });

    const before = await resolveVoucherPublic(db.prisma, "gift-test");
    expect(before?.status).toBe("TRANSFER_PENDING");

    await claimPendingGiftForStaffRedeem(db.prisma, voucher.id);

    const after = await resolveVoucherPublic(db.prisma, "GIFT-TEST");
    expect(after?.status).toBe("ACTIVE");
    const updated = await db.prisma.voucher.findUniqueOrThrow({
      where: { id: voucher.id },
    });
    expect(updated.ownerCustomerId).toBe(to.id);
    expect(updated.transferredOnce).toBe(true);
  });
});
