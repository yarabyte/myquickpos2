import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { resetEnvCache } from "@/lib/env";
import { renameDevice } from "@/server/services/devices";
import { hashPin } from "@/server/services/pin";
import {
  getTestDatabase,
  resetPosTables,
  type TestDatabase,
} from "../helpers/db";
import { validEnvFixture } from "../helpers/env";

describe("renommage appareil", () => {
  let db: TestDatabase;
  let adminId: string;
  let deviceId: string;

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
    const device = await p.device.create({
      data: {
        name: "Caisse 1",
        kind: "POS",
        tokenHash: `hash-${Date.now()}-${Math.random()}`,
      },
    });
    deviceId = device.id;
  });

  it("renomme un appareil actif et écrit l’audit", async () => {
    const beforeCount = await db.prisma.auditLog.count({
      where: { action: "device.renamed", entityId: deviceId },
    });
    const result = await renameDevice(db.prisma, {
      deviceId,
      name: "  Caisse principale  ",
      actorId: adminId,
    });
    expect(result).toEqual({
      ok: true,
      id: deviceId,
      name: "Caisse principale",
    });

    const row = await db.prisma.device.findUniqueOrThrow({
      where: { id: deviceId },
    });
    expect(row.name).toBe("Caisse principale");

    const afterCount = await db.prisma.auditLog.count({
      where: { action: "device.renamed", entityId: deviceId },
    });
    expect(afterCount).toBe(beforeCount + 1);
  });

  it("refuse un appareil révoqué", async () => {
    await db.prisma.device.update({
      where: { id: deviceId },
      data: { isActive: false },
    });
    const result = await renameDevice(db.prisma, {
      deviceId,
      name: "Autre",
      actorId: adminId,
    });
    expect(result).toEqual({ ok: false, reason: "NOT_FOUND" });
  });
});
