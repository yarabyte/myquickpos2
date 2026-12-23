import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { v7 as uuidv7 } from "uuid";
import { getEnv, resetEnvCache } from "@/lib/env";
import { generateVoucherDisplayCode } from "@/server/domain/voucher-code";
import { generateOpaqueToken, hashToken } from "@/server/domain/voucher-token";
import { openSession } from "@/server/services/cash-session";
import { createCategory, createProduct } from "@/server/services/catalog";
import {
  addOrderLine,
  applyVoucherToOrder,
  openOrder,
  sendOrder,
} from "@/server/services/orders";
import { collectPayment } from "@/server/services/payments";
import { hashPin } from "@/server/services/pin";
import { createTable, createZone } from "@/server/services/tables";
import {
  claimPendingGiftForStaffRedeem,
  listCustomerVouchers,
} from "@/server/services/vouchers";
import {
  getTestDatabase,
  resetPosTables,
  type TestDatabase,
} from "../helpers/db";
import { validEnvFixture } from "../helpers/env";

describe("utilisation d’un bon à l’encaissement", () => {
  let db: TestDatabase;
  let cashierId: string;
  let waiterId: string;
  let buffetId: string;
  let drinkId: string;
  let tableId: string;
  let customerId: string;

  beforeAll(async () => {
    for (const [k, v] of Object.entries(validEnvFixture())) {
      process.env[k] = v;
    }
    resetEnvCache();
    getEnv();
    db = await getTestDatabase();
  }, 180_000);

  afterAll(async () => {
    await db.stop();
  });

  beforeEach(async () => {
    const p = db.prisma;
    await resetPosTables(p);
    await p.user.deleteMany();
    await p.customer.deleteMany();

    const pinHash = await hashPin("1234");
    const cashier = await p.user.create({
      data: {
        phone: "+237600000011",
        firstName: "Caisse",
        lastName: "Test",
        role: "CASHIER",
        pinHash,
      },
    });
    const waiter = await p.user.create({
      data: {
        phone: "+237600000012",
        firstName: "Serveuse",
        lastName: "Test",
        role: "WAITER",
        pinHash,
      },
    });
    cashierId = cashier.id;
    waiterId = waiter.id;

    const customer = await p.customer.create({
      data: {
        phone: "+237690000099",
        firstName: "Awa",
        lastName: "Test",
        customerNumber: "MQ-00999",
      },
    });
    customerId = customer.id;

    const zone = await createZone(p, { name: "Salle" });
    const table = await createTable(p, {
      zoneId: zone.id,
      number: 8,
      seats: 4,
    });
    tableId = table.id;
    const cat = await createCategory(p, { name: "Carte" });
    const buffet = await createProduct(p, {
      categoryId: cat.id,
      name: "Buffet midi",
      priceTtc: 5000,
      kind: "BUFFET",
    });
    const drink = await createProduct(p, {
      categoryId: cat.id,
      name: "Jus",
      priceTtc: 1000,
      kind: "STANDARD",
    });
    buffetId = buffet.id;
    drinkId = drink.id;
  });

  async function createActiveVoucher() {
    const token = generateOpaqueToken();
    const voucher = await db.prisma.voucher.create({
      data: {
        publicToken: token,
        displayCode: generateVoucherDisplayCode(),
        codeHash: hashToken(generateOpaqueToken(), getEnv().OTP_PEPPER),
        kind: "PREPAID",
        productId: buffetId,
        status: "ACTIVE",
        ownerCustomerId: customerId,
        priceTtcSnapshot: 5000,
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    });
    return { token, voucher };
  }

  it("marque le bon utilisé même si la caisse encaisse sans renvoyer le jeton", async () => {
    const { token, voucher } = await createActiveVoucher();
    const orderId = uuidv7();
    await openOrder(db.prisma, {
      id: orderId,
      tableId,
      outlet: "SALLE",
      covers: 1,
      waiterId,
    });
    await applyVoucherToOrder(db.prisma, {
      orderId,
      publicToken: token,
      expectedVersion: 1,
    });
    await addOrderLine(db.prisma, {
      orderId,
      productId: drinkId,
      qty: 1,
      expectedVersion: 2,
    });
    await sendOrder(db.prisma, { orderId, expectedVersion: 3 });

    const session = await openSession(db.prisma, {
      openedBy: cashierId,
      openingFloat: 10_000,
    });
    const result = await collectPayment(db.prisma, {
      orderId,
      cashSessionId: session.id,
      actorId: cashierId,
      payments: [
        {
          method: "CARD",
          amount: 1000,
          reference: "CB-1",
          idempotencyKey: uuidv7(),
        },
      ],
    });

    const updated = await db.prisma.voucher.findUniqueOrThrow({
      where: { id: voucher.id },
    });
    expect(updated.status).toBe("REDEEMED");
    expect(updated.redeemedTicketId).toBe(result.ticketId);
    expect(updated.redeemedAt).toBeInstanceOf(Date);

    const listed = await listCustomerVouchers(db.prisma, customerId);
    const row = listed.find((v) => v.id === voucher.id);
    expect(row?.effectiveStatus).toBe("REDEEMED");
    expect(row?.redeemedAt).toBeTruthy();
  });

  it("n’applique pas deux fois le même bon sur une commande ouverte", async () => {
    const { token } = await createActiveVoucher();
    const firstOrderId = uuidv7();
    await openOrder(db.prisma, {
      id: firstOrderId,
      tableId,
      outlet: "SALLE",
      covers: 1,
      waiterId,
    });
    await applyVoucherToOrder(db.prisma, {
      orderId: firstOrderId,
      publicToken: token,
      expectedVersion: 1,
    });

    await expect(
      applyVoucherToOrder(db.prisma, {
        orderId: firstOrderId,
        publicToken: token,
        expectedVersion: 2,
      }),
    ).rejects.toThrow("VOUCHER_ALREADY_APPLIED");
  });

  it("encaisse un ticket à 0 XAF couvert par un bon et marque le bon utilisé", async () => {
    const { token, voucher } = await createActiveVoucher();
    const orderId = uuidv7();
    await openOrder(db.prisma, {
      id: orderId,
      tableId,
      outlet: "SALLE",
      covers: 1,
      waiterId,
    });
    await applyVoucherToOrder(db.prisma, {
      orderId,
      publicToken: token,
      expectedVersion: 1,
    });
    await sendOrder(db.prisma, { orderId, expectedVersion: 2 });

    const session = await openSession(db.prisma, {
      openedBy: cashierId,
      openingFloat: 10_000,
    });
    const result = await collectPayment(db.prisma, {
      orderId,
      cashSessionId: session.id,
      actorId: cashierId,
      payments: [],
    });

    expect(result.totalTtc).toBe(0);
    const updated = await db.prisma.voucher.findUniqueOrThrow({
      where: { id: voucher.id },
    });
    expect(updated.status).toBe("REDEEMED");
    expect(updated.redeemedTicketId).toBe(result.ticketId);
  });

  it("encaisse un bon offert encore en attente d’acceptation", async () => {
    const recipient = await db.prisma.customer.create({
      data: {
        phone: "+237690000088",
        firstName: "Lea",
        lastName: "Gift",
        customerNumber: "MQ-00888",
      },
    });
    const token = generateOpaqueToken();
    const displayCode = generateVoucherDisplayCode();
    const voucher = await db.prisma.voucher.create({
      data: {
        publicToken: token,
        displayCode,
        codeHash: hashToken(generateOpaqueToken(), getEnv().OTP_PEPPER),
        kind: "PREPAID",
        productId: buffetId,
        status: "TRANSFER_PENDING",
        ownerCustomerId: customerId,
        priceTtcSnapshot: 5000,
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    });
    await db.prisma.voucherTransfer.create({
      data: {
        voucherId: voucher.id,
        fromCustomerId: customerId,
        toPhone: recipient.phone,
        tokenHash: hashToken(generateOpaqueToken(), getEnv().OTP_PEPPER),
        status: "PENDING",
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    });

    const orderId = uuidv7();
    await openOrder(db.prisma, {
      id: orderId,
      tableId,
      outlet: "SALLE",
      covers: 1,
      waiterId,
    });
    await applyVoucherToOrder(db.prisma, {
      orderId,
      publicToken: displayCode,
      expectedVersion: 1,
    });
    await sendOrder(db.prisma, { orderId, expectedVersion: 2 });

    const session = await openSession(db.prisma, {
      openedBy: cashierId,
      openingFloat: 10_000,
    });
    await collectPayment(db.prisma, {
      orderId,
      cashSessionId: session.id,
      actorId: cashierId,
      payments: [],
    });

    const updated = await db.prisma.voucher.findUniqueOrThrow({
      where: { id: voucher.id },
    });
    expect(updated.status).toBe("REDEEMED");
    expect(updated.ownerCustomerId).toBe(recipient.id);

    const senderList = await listCustomerVouchers(db.prisma, customerId);
    expect(senderList.find((v) => v.id === voucher.id)).toBeUndefined();
    const recipientList = await listCustomerVouchers(db.prisma, recipient.id);
    expect(
      recipientList.find((v) => v.id === voucher.id)?.effectiveStatus,
    ).toBe("REDEEMED");

    await expect(
      claimPendingGiftForStaffRedeem(db.prisma, voucher.id),
    ).resolves.toBeTruthy();
  });
});
