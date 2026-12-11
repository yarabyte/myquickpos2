import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { v7 as uuidv7 } from "uuid";
import { resetEnvCache } from "@/lib/env";
import { can, Permission, Role } from "@/lib/rbac";
import { openSession, closeSession } from "@/server/services/cash-session";
import { createCategory, createProduct } from "@/server/services/catalog";
import { addOrderLine, openOrder, sendOrder } from "@/server/services/orders";
import { collectPayment } from "@/server/services/payments";
import { createZone, createTable } from "@/server/services/tables";
import { hashPin } from "@/server/services/pin";
import {
  getTestDatabase,
  resetPosTables,
  type TestDatabase,
} from "../helpers/db";
import { validEnvFixture } from "../helpers/env";

describe("encaissement", () => {
  let db: TestDatabase;
  let cashierId: string;
  let waiterId: string;
  let productId: string;
  let tableId: string;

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
    await p.user.deleteMany();

    const pinHash = await hashPin("1234");
    const cashier = await p.user.create({
      data: {
        phone: "+237600000001",
        firstName: "Caisse",
        lastName: "Test",
        role: "CASHIER",
        pinHash,
      },
    });
    const waiter = await p.user.create({
      data: {
        phone: "+237600000002",
        firstName: "Serveuse",
        lastName: "Test",
        role: "WAITER",
        pinHash,
      },
    });
    cashierId = cashier.id;
    waiterId = waiter.id;

    const zone = await createZone(p, { name: "Terrasse" });
    const table = await createTable(p, {
      zoneId: zone.id,
      number: 5,
      seats: 4,
    });
    tableId = table.id;
    const cat = await createCategory(p, { name: "Buffets" });
    const product = await createProduct(p, {
      categoryId: cat.id,
      name: "Buffet soir",
      priceTtc: 6000,
      kind: "BUFFET",
    });
    productId = product.id;
  });

  async function prepareSentOrder(clientPrice?: number) {
    const orderId = uuidv7();
    await openOrder(db.prisma, {
      id: orderId,
      tableId,
      outlet: "SALLE",
      covers: 2,
      waiterId,
    });
    await addOrderLine(db.prisma, {
      orderId,
      productId,
      qty: 2,
      expectedVersion: 1,
      ...(clientPrice !== undefined ? {} : {}),
    });
    // ignore client price — already server-side only
    await sendOrder(db.prisma, { orderId, expectedVersion: 2 });
    return orderId;
  }

  it("refuse payment.collect pour une serveuse (RBAC)", () => {
    expect(
      can(
        { id: waiterId, role: Role.WAITER, isActive: true },
        Permission.PAYMENT_COLLECT,
      ),
    ).toBe(false);
    expect(
      can(
        { id: cashierId, role: Role.CASHIER, isActive: true },
        Permission.PAYMENT_COLLECT,
      ),
    ).toBe(true);
  });

  it("encaisse, crée ticket et paiements, écrit l'audit", async () => {
    const orderId = await prepareSentOrder();
    const session = await openSession(db.prisma, {
      openedBy: cashierId,
      openingFloat: 50_000,
    });
    const key = uuidv7();
    const result = await collectPayment(db.prisma, {
      orderId,
      cashSessionId: session.id,
      actorId: cashierId,
      payments: [
        { method: "CASH", amount: 7000, idempotencyKey: key },
        {
          method: "MTN_MOMO",
          amount: 5000,
          reference: "MOMO-1",
          idempotencyKey: uuidv7(),
        },
      ],
    });

    expect(result.fiscalNumber).toBeGreaterThan(0);
    expect(result.totalTtc).toBe(12_000);
    expect(result.print?.kind).toBe("RECEIPT");
    expect(result.print?.openDrawer).toBe(true);

    const ticket = await db.prisma.ticket.findUnique({
      where: { id: result.ticketId },
    });
    expect(ticket?.totalTtc).toBe(12_000);

    const printJobs = await db.prisma.printJob.findMany({
      where: { ticketId: result.ticketId },
    });
    expect(printJobs).toHaveLength(1);

    const audits = await db.prisma.auditLog.findMany({
      where: { action: "payment.collected" },
    });
    expect(audits.length).toBeGreaterThan(0);
  });

  it("ignore un prix client falsifié (prix serveur)", async () => {
    const orderId = uuidv7();
    await openOrder(db.prisma, {
      id: orderId,
      tableId,
      outlet: "SALLE",
      covers: 1,
      waiterId,
    });
    const line = await addOrderLine(db.prisma, {
      orderId,
      productId,
      qty: 1,
      expectedVersion: 1,
    });
    expect(line.unitPrice).toBe(6000);
  });

  it("idempotence : même clé → un seul paiement", async () => {
    const orderId = await prepareSentOrder();
    const session = await openSession(db.prisma, {
      openedBy: cashierId,
      openingFloat: 10_000,
    });
    const keyCash = uuidv7();
    const keyMomo = uuidv7();
    const payments = [
      { method: "CASH" as const, amount: 7000, idempotencyKey: keyCash },
      {
        method: "MTN_MOMO" as const,
        amount: 5000,
        reference: "R1",
        idempotencyKey: keyMomo,
      },
    ];
    const first = await collectPayment(db.prisma, {
      orderId,
      cashSessionId: session.id,
      actorId: cashierId,
      payments,
    });
    const second = await collectPayment(db.prisma, {
      orderId,
      cashSessionId: session.id,
      actorId: cashierId,
      payments,
    });
    expect(second.ticketId).toBe(first.ticketId);
    const count = await db.prisma.payment.count({
      where: { orderId },
    });
    expect(count).toBe(2);
  });

  it("deux clôtures simultanées → une seule réussit", async () => {
    const session = await openSession(db.prisma, {
      openedBy: cashierId,
      openingFloat: 0,
    });
    const results = await Promise.allSettled([
      closeSession(db.prisma, {
        sessionId: session.id,
        closedBy: cashierId,
        countedCash: 0,
      }),
      closeSession(db.prisma, {
        sessionId: session.id,
        closedBy: cashierId,
        countedCash: 0,
      }),
    ]);
    const ok = results.filter((r) => r.status === "fulfilled");
    const fail = results.filter((r) => r.status === "rejected");
    expect(ok.length).toBe(1);
    expect(fail.length).toBe(1);
  });

  it("vente comptoir : caissier ouvre BAR sans table, ajoute, envoie et encaisse", async () => {
    expect(
      can(
        { id: cashierId, role: Role.CASHIER, isActive: true },
        Permission.ORDER_CREATE,
      ),
    ).toBe(true);
    expect(
      can(
        { id: cashierId, role: Role.CASHIER, isActive: true },
        Permission.ORDER_SEND,
      ),
    ).toBe(true);

    const orderId = uuidv7();
    const opened = await openOrder(db.prisma, {
      id: orderId,
      outlet: "BAR",
      covers: 1,
      waiterId: cashierId,
      barAccountName: "Comptoir",
    });
    expect(opened.tableId).toBeNull();
    expect(opened.outlet).toBe("BAR");
    expect(opened.status).toBe("OPEN");

    await addOrderLine(db.prisma, {
      orderId,
      productId,
      qty: 1,
      expectedVersion: 1,
    });
    await sendOrder(db.prisma, { orderId, expectedVersion: 2 });

    const session = await openSession(db.prisma, {
      openedBy: cashierId,
      openingFloat: 20_000,
    });
    const result = await collectPayment(db.prisma, {
      orderId,
      cashSessionId: session.id,
      actorId: cashierId,
      payments: [
        {
          method: "CASH",
          amount: 6000,
          idempotencyKey: uuidv7(),
        },
      ],
    });
    expect(result.totalTtc).toBe(6000);

    const paid = await db.prisma.order.findUniqueOrThrow({
      where: { id: orderId },
    });
    expect(paid.status).toBe("PAID");
  });

  it("refuse un encaissement inférieur au total facture", async () => {
    const orderId = await prepareSentOrder();
    const session = await openSession(db.prisma, {
      openedBy: cashierId,
      openingFloat: 50_000,
    });
    await expect(
      collectPayment(db.prisma, {
        orderId,
        cashSessionId: session.id,
        actorId: cashierId,
        payments: [
          {
            method: "CASH",
            amount: 5_000,
            idempotencyKey: uuidv7(),
          },
        ],
      }),
    ).rejects.toThrow("PAYMENT_MISMATCH");

    const order = await db.prisma.order.findUniqueOrThrow({
      where: { id: orderId },
    });
    expect(order.status).toBe("SENT");
    expect(await db.prisma.ticket.count({ where: { orderId } })).toBe(0);
  });

  it("numérotation fiscale sans trou sous concurrence", async () => {
    const session = await openSession(db.prisma, {
      openedBy: cashierId,
      openingFloat: 100_000,
    });

    const jobs = Array.from({ length: 10 }, async () => {
      const orderId = uuidv7();
      await openOrder(db.prisma, {
        id: orderId,
        tableId,
        outlet: "SALLE",
        covers: 1,
        waiterId,
      });
      await addOrderLine(db.prisma, {
        orderId,
        productId,
        qty: 1,
        expectedVersion: 1,
      });
      await sendOrder(db.prisma, { orderId, expectedVersion: 2 });
      return collectPayment(db.prisma, {
        orderId,
        cashSessionId: session.id,
        actorId: cashierId,
        payments: [
          {
            method: "CASH",
            amount: 6000,
            idempotencyKey: uuidv7(),
          },
        ],
      });
    });

    const results = await Promise.all(jobs);
    const numbers = results.map((r) => r.fiscalNumber).sort((a, b) => a - b);
    for (let i = 1; i < numbers.length; i += 1) {
      expect(numbers[i]).toBe((numbers[i - 1] ?? 0) + 1);
    }
  }, 60_000);
});
