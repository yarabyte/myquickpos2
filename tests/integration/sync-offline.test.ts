import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { v7 as uuidv7 } from "uuid";
import { resetEnvCache } from "@/lib/env";
import { createCategory, createProduct } from "@/server/services/catalog";
import { hashPin } from "@/server/services/pin";
import { createZone, createTable } from "@/server/services/tables";
import { processSyncBatch } from "@/server/services/sync";
import {
  getTestDatabase,
  resetPosTables,
  type TestDatabase,
} from "../helpers/db";
import { validEnvFixture } from "../helpers/env";

describe("sync hors ligne", () => {
  let db: TestDatabase;
  let waiterId: string;
  let cashierId: string;
  let productId: string;
  let tableId: string;
  let deviceA: string;
  let deviceB: string;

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
    await p.deviceUser.deleteMany();
    await p.device.deleteMany();
    await p.user.deleteMany();

    const pinHash = await hashPin("1234");
    const waiter = await p.user.create({
      data: {
        phone: "+237600000011",
        firstName: "Serveuse",
        lastName: "Sync",
        role: "WAITER",
        pinHash,
      },
    });
    const cashier = await p.user.create({
      data: {
        phone: "+237600000012",
        firstName: "Caisse",
        lastName: "Sync",
        role: "CASHIER",
        pinHash,
      },
    });
    waiterId = waiter.id;
    cashierId = cashier.id;

    const a = await p.device.create({
      data: {
        name: "Tablette A",
        kind: "TABLET",
        tokenHash: `hash-a-${uuidv7()}`,
        stationCode: "T1",
      },
    });
    const b = await p.device.create({
      data: {
        name: "Caisse B",
        kind: "POS",
        tokenHash: `hash-b-${uuidv7()}`,
        stationCode: "C1",
      },
    });
    deviceA = a.id;
    deviceB = b.id;

    await p.deviceUser.createMany({
      data: [
        { deviceId: deviceA, userId: waiterId },
        { deviceId: deviceA, userId: cashierId },
        { deviceId: deviceB, userId: waiterId },
        { deviceId: deviceB, userId: cashierId },
      ],
    });

    const zone = await createZone(p, { name: "Salon" });
    const table = await createTable(p, {
      zoneId: zone.id,
      number: 1,
      seats: 4,
    });
    tableId = table.id;
    const cat = await createCategory(p, { name: "Buffets" });
    const product = await createProduct(p, {
      categoryId: cat.id,
      name: "Buffet",
      priceTtc: 5000,
      kind: "BUFFET",
    });
    productId = product.id;
  });

  it("rejouer deux fois le même lot ne crée pas de doublon", async () => {
    const orderId = uuidv7();
    const opId = uuidv7();
    const ops = [
      {
        id: opId,
        type: "order.create" as const,
        deviceId: deviceA,
        userId: waiterId,
        createdAt: new Date().toISOString(),
        payload: {
          orderId,
          tableId,
          outlet: "SALLE" as const,
          covers: 2,
          waiterId,
        },
      },
    ];

    const first = await processSyncBatch(db.prisma, {
      deviceId: deviceA,
      operations: ops,
    });
    const second = await processSyncBatch(db.prisma, {
      deviceId: deviceA,
      operations: ops,
    });

    expect(first[0]?.status).toBe("applied");
    expect(second[0]?.status).toBe("duplicate");
    expect(await db.prisma.order.count({ where: { id: orderId } })).toBe(1);
  });

  it("refuse une opération d'un autre appareil", async () => {
    const results = await processSyncBatch(db.prisma, {
      deviceId: deviceA,
      operations: [
        {
          id: uuidv7(),
          type: "order.create",
          deviceId: deviceB,
          userId: waiterId,
          createdAt: new Date().toISOString(),
          payload: {
            orderId: uuidv7(),
            tableId,
            outlet: "SALLE",
            covers: 1,
            waiterId,
          },
        },
      ],
    });
    expect(results[0]?.status).toBe("rejected");
    if (results[0]?.status === "rejected") {
      expect(results[0].reason).toBe("DEVICE_MISMATCH");
    }
  });

  it("attribue des numéros fiscaux sans trou pour deux appareils", async () => {
    const cashSessionId = uuidv7();
    await processSyncBatch(db.prisma, {
      deviceId: deviceB,
      operations: [
        {
          id: uuidv7(),
          type: "cash.open",
          deviceId: deviceB,
          userId: cashierId,
          createdAt: new Date().toISOString(),
          payload: {
            cashSessionId,
            openingFloat: 10000,
            openedBy: cashierId,
          },
        },
      ],
    });

    async function prepareOrder(deviceId: string) {
      const orderId = uuidv7();
      const lineId = uuidv7();
      await processSyncBatch(db.prisma, {
        deviceId,
        operations: [
          {
            id: uuidv7(),
            type: "order.create",
            deviceId,
            userId: waiterId,
            createdAt: new Date().toISOString(),
            payload: {
              orderId,
              outlet: "SALLE",
              covers: 1,
              waiterId,
            },
          },
          {
            id: uuidv7(),
            type: "order.addLine",
            deviceId,
            userId: waiterId,
            createdAt: new Date().toISOString(),
            payload: {
              orderId,
              lineId,
              productId,
              qty: 1,
              unitPrice: 5000,
              vatRateBp: 1925,
              snapshotAt: new Date().toISOString(),
            },
          },
          {
            id: uuidv7(),
            type: "order.send",
            deviceId,
            userId: waiterId,
            createdAt: new Date().toISOString(),
            payload: { orderId },
          },
        ],
      });
      return orderId;
    }

    const [orderA, orderB] = await Promise.all([
      prepareOrder(deviceA),
      prepareOrder(deviceB),
    ]);

    async function collect(deviceId: string, orderId: string) {
      const payId = uuidv7();
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const results = await processSyncBatch(db.prisma, {
          deviceId,
          operations: [
            {
              id: payId,
              type: "payment.collect",
              deviceId,
              userId: cashierId,
              createdAt: new Date().toISOString(),
              payload: {
                orderId,
                idempotencyKey: payId,
                provisionalNumber: `T-${deviceId.slice(0, 4)}-0001`,
                method: "CASH" as const,
                amount: 5000,
                cashSessionId,
              },
            },
          ],
        });
        const status = results[0]?.status;
        if (status === "applied" || status === "duplicate") return;
        const reason =
          results[0]?.status === "rejected" ? results[0].reason : "";
        if (/serialize|write conflict|deadlock/i.test(reason)) {
          await new Promise((r) => setTimeout(r, 25 * (attempt + 1)));
          continue;
        }
        throw new Error(`sync failed: ${JSON.stringify(results[0])}`);
      }
      throw new Error("serialization retries exhausted");
    }

    await Promise.all([collect(deviceA, orderA), collect(deviceB, orderB)]);

    const tickets = await db.prisma.ticket.findMany({
      orderBy: { fiscalNumber: "asc" },
    });
    expect(tickets).toHaveLength(2);
    const first = tickets[0]?.fiscalNumber;
    const second = tickets[1]?.fiscalNumber;
    expect(first).toBeTypeOf("number");
    expect(second).toBeTypeOf("number");
    if (typeof first === "number" && typeof second === "number") {
      expect(second - first).toBe(1);
    }
    expect(new Set(tickets.map((t) => t.fiscalNumber)).size).toBe(2);
  });

  it("refuse order.voidLine sans preuve manager (C1)", async () => {
    const orderId = uuidv7();
    const lineId = uuidv7();
    await processSyncBatch(db.prisma, {
      deviceId: deviceA,
      operations: [
        {
          id: uuidv7(),
          type: "order.create",
          deviceId: deviceA,
          userId: waiterId,
          createdAt: new Date().toISOString(),
          payload: {
            orderId,
            tableId,
            outlet: "SALLE",
            covers: 1,
            waiterId,
          },
        },
        {
          id: uuidv7(),
          type: "order.addLine",
          deviceId: deviceA,
          userId: waiterId,
          createdAt: new Date().toISOString(),
          payload: {
            orderId,
            lineId,
            productId,
            qty: 1,
            unitPrice: 5000,
            vatRateBp: 1925,
            snapshotAt: new Date().toISOString(),
          },
        },
      ],
    });

    const results = await processSyncBatch(db.prisma, {
      deviceId: deviceA,
      operations: [
        {
          id: uuidv7(),
          type: "order.voidLine",
          deviceId: deviceA,
          userId: waiterId,
          createdAt: new Date().toISOString(),
          payload: {
            orderId,
            lineId,
            reason: "erreur saisie",
            managerPinProof: "0000",
          },
        },
      ],
    });
    expect(results[0]?.status).toBe("rejected");
    if (results[0]?.status === "rejected") {
      expect(results[0].reason).toBe("MANAGER_PIN_INVALID");
    }
    const line = await db.prisma.orderLine.findUnique({
      where: { id: lineId },
    });
    expect(line?.status).not.toBe("VOIDED");
  });

  it("accepte void avec PIN manager lié à l'appareil et rédige le PIN (C2/H1)", async () => {
    const pinHash = await hashPin("4242");
    const manager = await db.prisma.user.create({
      data: {
        phone: "+237600000099",
        firstName: "Mgr",
        lastName: "Bound",
        role: "MANAGER",
        pinHash,
      },
    });
    await db.prisma.deviceUser.create({
      data: { deviceId: deviceA, userId: manager.id },
    });

    const orderId = uuidv7();
    const lineId = uuidv7();
    await processSyncBatch(db.prisma, {
      deviceId: deviceA,
      operations: [
        {
          id: uuidv7(),
          type: "order.create",
          deviceId: deviceA,
          userId: waiterId,
          createdAt: new Date().toISOString(),
          payload: {
            orderId,
            outlet: "SALLE",
            covers: 1,
            waiterId,
          },
        },
        {
          id: uuidv7(),
          type: "order.addLine",
          deviceId: deviceA,
          userId: waiterId,
          createdAt: new Date().toISOString(),
          payload: {
            orderId,
            lineId,
            productId,
            qty: 1,
            unitPrice: 5000,
            vatRateBp: 1925,
            snapshotAt: new Date().toISOString(),
          },
        },
        {
          id: uuidv7(),
          type: "order.send",
          deviceId: deviceA,
          userId: waiterId,
          createdAt: new Date().toISOString(),
          payload: { orderId },
        },
      ],
    });

    const voidId = uuidv7();
    const results = await processSyncBatch(db.prisma, {
      deviceId: deviceA,
      operations: [
        {
          id: voidId,
          type: "order.voidLine",
          deviceId: deviceA,
          userId: waiterId,
          createdAt: new Date().toISOString(),
          payload: {
            orderId,
            lineId,
            reason: "client parti",
            managerPinProof: "4242",
          },
        },
      ],
    });
    expect(results[0]?.status).toBe("applied");

    const stored = await db.prisma.syncOperation.findUnique({
      where: { id: voidId },
    });
    const payload = stored?.payload as { managerPinProof?: string };
    expect(payload.managerPinProof).toBe("[REDACTED]");
  });

  it("refuse un userId non lié à l'appareil (H2)", async () => {
    const stranger = await db.prisma.user.create({
      data: {
        phone: "+237600000088",
        firstName: "Hors",
        lastName: "Device",
        role: "WAITER",
        pinHash: await hashPin("1111"),
      },
    });
    const results = await processSyncBatch(db.prisma, {
      deviceId: deviceA,
      operations: [
        {
          id: uuidv7(),
          type: "order.create",
          deviceId: deviceA,
          userId: stranger.id,
          createdAt: new Date().toISOString(),
          payload: {
            orderId: uuidv7(),
            outlet: "SALLE",
            covers: 1,
            waiterId: stranger.id,
          },
        },
      ],
    });
    expect(results[0]?.status).toBe("rejected");
    if (results[0]?.status === "rejected") {
      expect(results[0].reason).toBe("USER_NOT_ON_DEVICE");
    }
  });
});
