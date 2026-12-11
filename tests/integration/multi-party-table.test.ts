import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { v7 as uuidv7 } from "uuid";
import { resetEnvCache } from "@/lib/env";
import { createCategory, createProduct } from "@/server/services/catalog";
import {
  addOrderLine,
  openOrder,
  requestBill,
  sendOrder,
} from "@/server/services/orders";
import { collectPayment } from "@/server/services/payments";
import { openSession } from "@/server/services/cash-session";
import { createZone, createTable } from "@/server/services/tables";
import { hashPin } from "@/server/services/pin";
import {
  deriveFloorStatuses,
  floorStatusForTable,
} from "@/server/domain/table-floor-status";
import {
  getTestDatabase,
  resetPosTables,
  type TestDatabase,
} from "../helpers/db";
import { validEnvFixture } from "../helpers/env";

describe("multi-groupes sur une table", () => {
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
    if (db) await db.stop();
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

    const zone = await createZone(p, { name: "Salle" });
    const table = await createTable(p, {
      zoneId: zone.id,
      number: 4,
      seats: 4,
    });
    tableId = table.id;
    const cat = await createCategory(p, { name: "Buffets" });
    const product = await createProduct(p, {
      categoryId: cat.id,
      name: "Buffet midi",
      priceTtc: 5000,
      kind: "BUFFET",
    });
    productId = product.id;
  });

  it("attribue Groupe 1 puis Groupe 2 sur la même table", async () => {
    const id1 = uuidv7();
    const id2 = uuidv7();
    const first = await openOrder(db.prisma, {
      id: id1,
      tableId,
      outlet: "SALLE",
      covers: 2,
      waiterId,
    });
    const second = await openOrder(db.prisma, {
      id: id2,
      tableId,
      outlet: "SALLE",
      covers: 2,
      waiterId,
    });

    expect(first.partyLabel).toBe("Groupe 1");
    expect(second.partyLabel).toBe("Groupe 2");
    expect(first.tableId).toBe(tableId);
    expect(second.tableId).toBe(tableId);

    const table = await db.prisma.table.findUniqueOrThrow({
      where: { id: tableId },
    });
    expect(table.status).toBe("OCCUPIED");
  });

  it("backfill un legacy null en Groupe 1 avant d'ouvrir Groupe 2", async () => {
    const id1 = uuidv7();
    const id2 = uuidv7();
    await openOrder(db.prisma, {
      id: id1,
      tableId,
      outlet: "SALLE",
      covers: 2,
      waiterId,
    });
    await db.prisma.order.update({
      where: { id: id1 },
      data: { partyLabel: null },
    });

    const second = await openOrder(db.prisma, {
      id: id2,
      tableId,
      outlet: "SALLE",
      covers: 2,
      waiterId,
    });

    const first = await db.prisma.order.findUniqueOrThrow({
      where: { id: id1 },
    });
    expect(first.partyLabel).toBe("Groupe 1");
    expect(second.partyLabel).toBe("Groupe 2");
  });

  it("ne libère la table qu'après paiement du dernier groupe", async () => {
    const id1 = uuidv7();
    const id2 = uuidv7();
    await openOrder(db.prisma, {
      id: id1,
      tableId,
      outlet: "SALLE",
      covers: 2,
      waiterId,
    });
    await openOrder(db.prisma, {
      id: id2,
      tableId,
      outlet: "SALLE",
      covers: 2,
      waiterId,
    });

    await addOrderLine(db.prisma, {
      orderId: id1,
      productId,
      qty: 1,
      expectedVersion: 1,
    });
    await addOrderLine(db.prisma, {
      orderId: id2,
      productId,
      qty: 1,
      expectedVersion: 1,
    });
    await sendOrder(db.prisma, { orderId: id1, expectedVersion: 2 });
    await sendOrder(db.prisma, { orderId: id2, expectedVersion: 2 });

    const session = await openSession(db.prisma, {
      openedBy: cashierId,
      openingFloat: 20_000,
    });

    await collectPayment(db.prisma, {
      orderId: id1,
      cashSessionId: session.id,
      actorId: cashierId,
      payments: [
        {
          method: "CASH",
          amount: 5000,
          idempotencyKey: uuidv7(),
        },
      ],
    });

    const afterFirst = await db.prisma.table.findUniqueOrThrow({
      where: { id: tableId },
    });
    expect(afterFirst.status).toBe("OCCUPIED");

    const stillOpen = await db.prisma.order.findUniqueOrThrow({
      where: { id: id2 },
    });
    expect(stillOpen.status).toBe("SENT");

    await collectPayment(db.prisma, {
      orderId: id2,
      cashSessionId: session.id,
      actorId: cashierId,
      payments: [
        {
          method: "CASH",
          amount: 5000,
          idempotencyKey: uuidv7(),
        },
      ],
    });

    const afterSecond = await db.prisma.table.findUniqueOrThrow({
      where: { id: tableId },
    });
    expect(afterSecond.status).toBe("FREE");
  });

  it("marque BILL_REQUESTED seulement si tous les groupes ont demandé l'addition", async () => {
    const id1 = uuidv7();
    const id2 = uuidv7();
    await openOrder(db.prisma, {
      id: id1,
      tableId,
      outlet: "SALLE",
      covers: 2,
      waiterId,
    });
    await openOrder(db.prisma, {
      id: id2,
      tableId,
      outlet: "SALLE",
      covers: 2,
      waiterId,
    });

    await requestBill(db.prisma, { orderId: id1 });

    const afterOne = await db.prisma.table.findUniqueOrThrow({
      where: { id: tableId },
    });
    expect(afterOne.status).toBe("OCCUPIED");

    const floorOne = floorStatusForTable(tableId, [
      { tableId, status: "OPEN", billRequested: true },
      { tableId, status: "OPEN", billRequested: false },
    ]);
    expect(floorOne).toBe("OCCUPIED");

    await requestBill(db.prisma, { orderId: id2 });

    const afterAll = await db.prisma.table.findUniqueOrThrow({
      where: { id: tableId },
    });
    expect(afterAll.status).toBe("BILL_REQUESTED");

    const statuses = deriveFloorStatuses(
      [{ id: tableId, status: "BILL_REQUESTED" }],
      [
        { tableId, status: "OPEN", billRequested: true },
        { tableId, status: "OPEN", billRequested: true },
      ],
    );
    expect(statuses[tableId]).toBe("BILL_REQUESTED");
  });
});
