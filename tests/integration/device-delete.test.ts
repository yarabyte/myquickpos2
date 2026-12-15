import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { resetEnvCache } from "@/lib/env";
import { deleteDevice } from "@/server/services/devices";
import { hashPin } from "@/server/services/pin";
import {
  getTestDatabase,
  resetPosTables,
  type TestDatabase,
} from "../helpers/db";
import { validEnvFixture } from "../helpers/env";

describe("suppression appareil", () => {
  let db: TestDatabase;
  let adminId: string;
  let deviceId: string;
  let waiterId: string;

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
    await p.deviceUser.deleteMany();
    await p.devicePairing.deleteMany();
    await p.device.deleteMany();
    await p.user.deleteMany();

    const pinHash = await hashPin("1234");
    const admin = await p.user.create({
      data: {
        phone: `+2376000${String(Date.now()).slice(-6)}`,
        firstName: "Admin",
        lastName: "Test",
        role: "ADMIN",
        pinHash,
      },
    });
    adminId = admin.id;

    const waiter = await p.user.create({
      data: {
        phone: `+2376111${String(Date.now()).slice(-6)}`,
        firstName: "Serveur",
        lastName: "Test",
        role: "WAITER",
        pinHash,
      },
    });
    waiterId = waiter.id;

    const device = await p.device.create({
      data: {
        name: "Tablette salle",
        kind: "TABLET",
        tokenHash: `hash-${Date.now()}-${Math.random()}`,
        users: { create: [{ userId: waiter.id }] },
      },
    });
    deviceId = device.id;

    await p.devicePairing.create({
      data: {
        name: "Tablette salle",
        kind: "TABLET",
        codeHash: `code-${Date.now()}`,
        expiresAt: new Date(Date.now() + 60_000),
        usedAt: new Date(),
        deviceId: device.id,
      },
    });
  });

  it("supprime l’appareil, détache le pairing et écrit l’audit", async () => {
    const beforeCount = await db.prisma.auditLog.count({
      where: { action: "device.deleted", entityId: deviceId },
    });

    const result = await deleteDevice(db.prisma, {
      deviceId,
      actorId: adminId,
    });
    expect(result).toEqual({ ok: true });

    expect(
      await db.prisma.device.findUnique({ where: { id: deviceId } }),
    ).toBeNull();
    expect(await db.prisma.deviceUser.count({ where: { deviceId } })).toBe(0);

    const pairing = await db.prisma.devicePairing.findFirst({
      where: { name: "Tablette salle" },
    });
    expect(pairing?.deviceId).toBeNull();

    const afterCount = await db.prisma.auditLog.count({
      where: { action: "device.deleted", entityId: deviceId },
    });
    expect(afterCount).toBe(beforeCount + 1);

    // waiter still exists
    expect(
      await db.prisma.user.findUnique({ where: { id: waiterId } }),
    ).not.toBeNull();
  });

  it("refuse un appareil inconnu", async () => {
    const result = await deleteDevice(db.prisma, {
      deviceId: "missing",
      actorId: adminId,
    });
    expect(result).toEqual({ ok: false, reason: "NOT_FOUND" });
  });
});
