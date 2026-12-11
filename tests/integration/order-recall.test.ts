import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { v7 as uuidv7 } from "uuid";
import { resetEnvCache } from "@/lib/env";
import { createCategory, createProduct } from "@/server/services/catalog";
import {
  addOrderLine,
  listOpenOrders,
  openOrder,
  requestBill,
  sendOrder,
} from "@/server/services/orders";
import { createZone, createTable } from "@/server/services/tables";
import { hashPin } from "@/server/services/pin";
import { floorStatusForTable } from "@/server/domain/table-floor-status";
import {
  getTestDatabase,
  resetPosTables,
  type TestDatabase,
} from "../helpers/db";
import { validEnvFixture } from "../helpers/env";

describe("rappel commande SENT non payée", () => {
  let db: TestDatabase;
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

    const waiter = await p.user.create({
      data: {
        phone: "+237600000021",
        firstName: "Sam",
        lastName: "Recall",
        role: "WAITER",
        pinHash: await hashPin("4444"),
      },
    });
    waiterId = waiter.id;

    const zone = await createZone(p, { name: "Salon" });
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

  it("reprend une SENT, ajoute un DRAFT, renvoie à la caisse", async () => {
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
      qty: 1,
      expectedVersion: 1,
    });
    await sendOrder(db.prisma, { orderId, expectedVersion: 2 });

    const open = await listOpenOrders(db.prisma);
    const recalled = open.find((o) => o.id === orderId);
    expect(recalled?.status).toBe("SENT");
    expect(recalled).toBeDefined();
    if (!recalled) throw new Error("commande rappelée absente");
    expect(
      floorStatusForTable(tableId, [
        { tableId: recalled.tableId, status: recalled.status },
      ]),
    ).toBe("AT_CASHIER");

    // Modification : nouvelle ligne brouillon sur commande déjà SENT
    await addOrderLine(db.prisma, {
      orderId,
      productId,
      qty: 2,
      expectedVersion: 3,
    });

    const afterAdd = await db.prisma.orderLine.findMany({
      where: { orderId },
      orderBy: { createdAt: "asc" },
    });
    expect(afterAdd).toHaveLength(2);
    expect(afterAdd[0]?.status).toBe("SENT");
    expect(afterAdd[1]?.status).toBe("DRAFT");
    expect(afterAdd[1]?.qty).toBe(2);

    await sendOrder(db.prisma, { orderId, expectedVersion: 4 });

    const lines = await db.prisma.orderLine.findMany({ where: { orderId } });
    expect(lines.every((l) => l.status === "SENT")).toBe(true);
    expect(lines.reduce((n, l) => n + l.qty, 0)).toBe(3);

    const stillOpen = await listOpenOrders(db.prisma);
    expect(stillOpen.some((o) => o.id === orderId)).toBe(true);
  });

  it("addition après ajouts : send puis billRequestedAt", async () => {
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
      qty: 1,
      expectedVersion: 1,
    });
    await sendOrder(db.prisma, { orderId, expectedVersion: 2 });
    await addOrderLine(db.prisma, {
      orderId,
      productId,
      qty: 1,
      expectedVersion: 3,
    });
    await sendOrder(db.prisma, { orderId, expectedVersion: 4 });
    const billed = await requestBill(db.prisma, { orderId });
    expect(billed.billRequestedAt).toBeTruthy();
    expect(billed.status).toBe("SENT");
    const lines = await db.prisma.orderLine.findMany({ where: { orderId } });
    expect(lines.every((l) => l.status === "SENT")).toBe(true);
    expect(lines.reduce((n, l) => n + l.qty, 0)).toBe(2);
  });

  it("n'expose pas une commande PAID pour rappel", async () => {
    const orderId = uuidv7();
    await openOrder(db.prisma, {
      id: orderId,
      tableId,
      outlet: "SALLE",
      covers: 1,
      waiterId,
    });
    await db.prisma.order.update({
      where: { id: orderId },
      data: { status: "PAID" },
    });

    const open = await listOpenOrders(db.prisma);
    expect(open.find((o) => o.id === orderId)).toBeUndefined();
    expect(floorStatusForTable(tableId, open)).toBe("FREE");
  });
});
