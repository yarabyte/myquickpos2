import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getEnv, resetEnvCache } from "@/lib/env";
import { generateOpaqueToken, hashToken } from "@/server/domain/voucher-token";
import {
  acceptIncomingGift,
  listClientSpaceVouchers,
  listIncomingPendingGifts,
} from "@/server/services/vouchers";
import {
  getTestDatabase,
  resetPosTables,
  type TestDatabase,
} from "../helpers/db";
import { validEnvFixture } from "../helpers/env";

describe("espace client et bons offerts", () => {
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
    await resetPosTables(db.prisma);
    await db.prisma.customer.deleteMany();
  });

  async function seedGift() {
    const cat = await db.prisma.category.create({ data: { name: "Buffets" } });
    const product = await db.prisma.product.create({
      data: {
        categoryId: cat.id,
        name: "Buffet midi",
        priceTtc: 5000,
        kind: "BUFFET",
      },
    });
    const from = await db.prisma.customer.create({
      data: {
        phone: "+237690000021",
        firstName: "Awa",
        lastName: "A",
        customerNumber: "MQ-00021",
      },
    });
    const to = await db.prisma.customer.create({
      data: {
        phone: "+237690000022",
        firstName: "Lea",
        lastName: "B",
        customerNumber: "MQ-00022",
      },
    });
    const voucher = await db.prisma.voucher.create({
      data: {
        publicToken: generateOpaqueToken(),
        displayCode: "GIFT-SYNC",
        codeHash: hashToken(generateOpaqueToken(), getEnv().OTP_PEPPER),
        kind: "PREPAID",
        productId: product.id,
        status: "TRANSFER_PENDING",
        ownerCustomerId: from.id,
        priceTtcSnapshot: 5000,
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    });
    const transfer = await db.prisma.voucherTransfer.create({
      data: {
        voucherId: voucher.id,
        fromCustomerId: from.id,
        toPhone: to.phone,
        tokenHash: hashToken(generateOpaqueToken(), getEnv().OTP_PEPPER),
        status: "PENDING",
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    });
    return { from, to, voucher, transfer };
  }

  it("montre l’offre en cours au donneur et le cadeau en attente au destinataire", async () => {
    const { from, to, voucher, transfer } = await seedGift();

    const sender = await listClientSpaceVouchers(db.prisma, from.id);
    expect(sender.find((v) => v.id === voucher.id)?.effectiveStatus).toBe(
      "TRANSFER_PENDING",
    );

    const incoming = await listIncomingPendingGifts(db.prisma, to.phone);
    expect(incoming).toEqual([
      expect.objectContaining({
        transferId: transfer.id,
        voucherId: voucher.id,
        productName: "Buffet midi",
      }),
    ]);
    expect(incoming[0]).not.toHaveProperty("publicToken");
  });

  it("passe le bon chez le destinataire après acceptation, puis le marque utilisé", async () => {
    const { from, to, voucher, transfer } = await seedGift();

    await acceptIncomingGift(db.prisma, {
      transferId: transfer.id,
      acceptorCustomerId: to.id,
      acceptorPhone: to.phone,
    });

    const recipientActive = await listClientSpaceVouchers(db.prisma, to.id);
    expect(
      recipientActive.find((v) => v.id === voucher.id)?.effectiveStatus,
    ).toBe("ACTIVE");
    const senderAfterGift = await listClientSpaceVouchers(db.prisma, from.id);
    expect(
      senderAfterGift.find((v) => v.id === voucher.id)?.effectiveStatus,
    ).toBe("TRANSFERRED");
    expect(senderAfterGift.find((v) => v.id === voucher.id)?.publicToken).toBe(
      "",
    );

    await db.prisma.voucher.update({
      where: { id: voucher.id },
      data: {
        status: "REDEEMED",
        redeemedAt: new Date(),
      },
    });

    const recipientUsed = await listClientSpaceVouchers(db.prisma, to.id);
    expect(
      recipientUsed.find((v) => v.id === voucher.id)?.effectiveStatus,
    ).toBe("REDEEMED");
    const senderUsed = await listClientSpaceVouchers(db.prisma, from.id);
    expect(senderUsed.find((v) => v.id === voucher.id)?.effectiveStatus).toBe(
      "REDEEMED",
    );
  });

  it("refuse l’acceptation d’un cadeau destiné à un autre numéro", async () => {
    const { transfer } = await seedGift();
    const other = await db.prisma.customer.create({
      data: {
        phone: "+237690000023",
        firstName: "C",
        lastName: "C",
        customerNumber: "MQ-00023",
      },
    });

    await expect(
      acceptIncomingGift(db.prisma, {
        transferId: transfer.id,
        acceptorCustomerId: other.id,
        acceptorPhone: other.phone,
      }),
    ).rejects.toThrow("NOT_FOUND");
  });
});
