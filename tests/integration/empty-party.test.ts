import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { v7 as uuidv7 } from "uuid";
import { resetEnvCache } from "@/lib/env";
import { createCategory, createProduct } from "@/server/services/catalog";
import {
  addOrderLine,
  discardEmptyParty,
  listOpenOrders,
  openOrder,
  removeDraftLine,
  sendOrder,
  voidOrderLine,
} from "@/server/services/orders";
import { createZone, createTable } from "@/server/services/tables";
import { hashPin } from "@/server/services/pin";
import {
  getTestDatabase,
  resetPosTables,
  type TestDatabase,
} from "../helpers/db";
import { validEnvFixture } from "../helpers/env";

describe("groupe vidé sur une table", () => {
  let db: TestDatabase;
  let waiterId: string;
  let managerId: string;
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
    const waiter = await p.user.create({
      data: {
        phone: "+237600000012",
        firstName: "Serveuse",
        lastName: "Test",
        role: "WAITER",
        pinHash,
      },
    });
    const manager = await p.user.create({
      data: {
        phone: "+237600000013",
        firstName: "Manager",
        lastName: "Test",
        role: "MANAGER",
        pinHash,
      },
    });
    waiterId = waiter.id;
    managerId = manager.id;

    const zone = await createZone(p, { name: "Salle" });
    const table = await createTable(p, {
      zoneId: zone.id,
      number: 7,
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

  async function openParty() {
    return openOrder(db.prisma, {
      id: uuidv7(),
      tableId,
      outlet: "SALLE",
      covers: 2,
      waiterId,
    });
  }

  it("ferme le groupe et libère la table quand la dernière ligne est retirée", async () => {
    const order = await openParty();
    const line = await addOrderLine(db.prisma, {
      orderId: order.id,
      productId,
      qty: 1,
      expectedVersion: 1,
    });

    const result = await removeDraftLine(db.prisma, {
      orderId: order.id,
      lineId: line.id,
      expectedVersion: 2,
    });

    expect(result.closed).toBe(true);
    const closed = await db.prisma.order.findUniqueOrThrow({
      where: { id: order.id },
    });
    expect(closed.status).toBe("VOID");
    const table = await db.prisma.table.findUniqueOrThrow({
      where: { id: tableId },
    });
    expect(table.status).toBe("FREE");
    expect(await listOpenOrders(db.prisma)).toHaveLength(0);
  });

  it("retire seulement le groupe vidé et laisse l’autre groupe", async () => {
    const first = await openParty();
    const second = await openParty();
    await addOrderLine(db.prisma, {
      orderId: first.id,
      productId,
      qty: 1,
      expectedVersion: 1,
    });
    const line = await addOrderLine(db.prisma, {
      orderId: second.id,
      productId,
      qty: 1,
      expectedVersion: 1,
    });

    await removeDraftLine(db.prisma, {
      orderId: second.id,
      lineId: line.id,
      expectedVersion: 2,
    });

    const remaining = await listOpenOrders(db.prisma);
    expect(remaining.map((order) => order.id)).toEqual([first.id]);
    const table = await db.prisma.table.findUniqueOrThrow({
      where: { id: tableId },
    });
    expect(table.status).toBe("OCCUPIED");
  });

  it("refuse d’abandonner un groupe qui a encore des articles", async () => {
    const order = await openParty();
    await addOrderLine(db.prisma, {
      orderId: order.id,
      productId,
      qty: 1,
      expectedVersion: 1,
    });

    await expect(
      discardEmptyParty(db.prisma, {
        orderId: order.id,
        expectedVersion: 2,
      }),
    ).rejects.toThrow("PARTY_NOT_EMPTY");

    const kept = await db.prisma.order.findUniqueOrThrow({
      where: { id: order.id },
    });
    expect(kept.status).toBe("OPEN");
  });

  it("abandonne un groupe ouvert sans article", async () => {
    const order = await openParty();

    const result = await discardEmptyParty(db.prisma, {
      orderId: order.id,
      expectedVersion: 1,
    });

    expect(result.closed).toBe(true);
    const table = await db.prisma.table.findUniqueOrThrow({
      where: { id: tableId },
    });
    expect(table.status).toBe("FREE");
  });

  it("ferme le groupe quand la dernière ligne envoyée est annulée", async () => {
    const order = await openParty();
    const line = await addOrderLine(db.prisma, {
      orderId: order.id,
      productId,
      qty: 1,
      expectedVersion: 1,
    });
    await sendOrder(db.prisma, { orderId: order.id, expectedVersion: 2 });

    await voidOrderLine(db.prisma, {
      orderId: order.id,
      lineId: line.id,
      reason: "Erreur",
      managerId,
    });

    const closed = await db.prisma.order.findUniqueOrThrow({
      where: { id: order.id },
    });
    expect(closed.status).toBe("VOID");
    const table = await db.prisma.table.findUniqueOrThrow({
      where: { id: tableId },
    });
    expect(table.status).toBe("FREE");
  });
});
