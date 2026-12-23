import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { v7 as uuidv7 } from "uuid";
import { resetEnvCache } from "@/lib/env";
import { can, Permission, Role } from "@/lib/rbac";
import { createCategory, createProduct } from "@/server/services/catalog";
import {
  attachCustomerToOrder,
  detachCustomerFromOrder,
  listOpenOrders,
  openOrder,
} from "@/server/services/orders";
import { createTable, createZone } from "@/server/services/tables";
import { hashPin } from "@/server/services/pin";
import {
  getTestDatabase,
  resetPosTables,
  type TestDatabase,
} from "../helpers/db";
import { validEnvFixture } from "../helpers/env";

describe("affectation client sur commande salle", () => {
  let db: TestDatabase;
  let waiterId: string;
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
    await p.customer.deleteMany();
    await p.user.deleteMany();

    const waiter = await p.user.create({
      data: {
        phone: "+237600000031",
        firstName: "Sam",
        lastName: "Salle",
        role: "WAITER",
        pinHash: await hashPin("4444"),
      },
    });
    waiterId = waiter.id;

    const zone = await createZone(p, { name: "Salle" });
    const table = await createTable(p, {
      zoneId: zone.id,
      number: 3,
      seats: 4,
    });
    tableId = table.id;
    const cat = await createCategory(p, { name: "Buffets" });
    await createProduct(p, {
      categoryId: cat.id,
      name: "Buffet",
      priceTtc: 5000,
      kind: "BUFFET",
    });
  });

  it("autorise la serveuse à lire et gérer un client", () => {
    expect(
      can(
        { id: waiterId, role: Role.WAITER, isActive: true },
        Permission.CUSTOMER_READ,
      ),
    ).toBe(true);
    expect(
      can(
        { id: waiterId, role: Role.WAITER, isActive: true },
        Permission.CUSTOMER_MANAGE,
      ),
    ).toBe(true);
    expect(
      can(
        { id: "c1", role: Role.CUSTOMER, isActive: true },
        Permission.CUSTOMER_MANAGE,
      ),
    ).toBe(false);
  });

  it("associe puis détache un client sur une commande ouverte", async () => {
    const customer = await db.prisma.customer.create({
      data: {
        phone: "+237690000088",
        firstName: "Ada",
        lastName: "Ngo",
        customerNumber: "MQ-0088",
      },
    });
    const orderId = uuidv7();
    await openOrder(db.prisma, {
      id: orderId,
      tableId,
      outlet: "SALLE",
      covers: 2,
      waiterId,
    });

    const attached = await attachCustomerToOrder(db.prisma, {
      orderId,
      customerId: customer.id,
      expectedVersion: 1,
    });
    expect(attached.customer.customerNumber).toBe("MQ-0088");

    const listed = await listOpenOrders(db.prisma);
    const open = listed.find((o) => o.id === orderId);
    expect(open?.customerId).toBe(customer.id);
    expect(open?.customer?.firstName).toBe("Ada");
    expect(open?.version).toBe(2);

    await detachCustomerFromOrder(db.prisma, {
      orderId,
      expectedVersion: 2,
    });
    const after = await db.prisma.order.findUnique({ where: { id: orderId } });
    expect(after?.customerId).toBeNull();
    expect(after?.status).toBe("OPEN");
  });

  it("refuse d’associer un client à une commande payée", async () => {
    const customer = await db.prisma.customer.create({
      data: {
        phone: "+237690000089",
        firstName: "Paul",
        lastName: "Mbarga",
        customerNumber: "MQ-0089",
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
    await db.prisma.order.update({
      where: { id: orderId },
      data: { status: "PAID" },
    });

    await expect(
      attachCustomerToOrder(db.prisma, {
        orderId,
        customerId: customer.id,
        expectedVersion: 1,
      }),
    ).rejects.toThrow("INVALID_TRANSITION");
  });
});
