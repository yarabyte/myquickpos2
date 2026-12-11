import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { hashToken } from "@/lib/crypto-token";
import { hashPin, verifyPinOnDevice } from "@/server/services/pin";
import { getTestDatabase, type TestDatabase } from "../helpers/db";
import { validEnvFixture } from "../helpers/env";
import { resetEnvCache } from "@/lib/env";

describe("PIN / appareil", () => {
  let db: TestDatabase;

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
    await db.prisma.deviceUser.deleteMany();
    await db.prisma.device.deleteMany();
    await db.prisma.user.deleteMany();
  });

  it("refuse un PIN sur appareil non enregistré", async () => {
    const result = await verifyPinOnDevice(db.prisma, {
      deviceId: "missing-device",
      pin: "1234",
      ip: "10.0.0.1",
    });
    expect(result).toEqual({ ok: false, reason: "DEVICE" });
  });

  it("verrouille après 5 PIN faux et écrit l'audit", async () => {
    const pinHash = await hashPin("4242");
    const user = await db.prisma.user.create({
      data: {
        phone: "+237690000030",
        firstName: "Sam",
        lastName: "Serveur",
        role: "WAITER",
        name: "Sam Serveur",
        pinHash,
      },
    });
    const device = await db.prisma.device.create({
      data: {
        name: "T1",
        kind: "TABLET",
        tokenHash: hashToken("device-token-1"),
        users: { create: [{ userId: user.id }] },
      },
    });

    for (let i = 0; i < 4; i += 1) {
      const r = await verifyPinOnDevice(db.prisma, {
        deviceId: device.id,
        pin: "0000",
        ip: "10.0.0.2",
      });
      expect(r.ok).toBe(false);
    }

    const fifth = await verifyPinOnDevice(db.prisma, {
      deviceId: device.id,
      pin: "0000",
      ip: "10.0.0.2",
    });
    expect(fifth).toEqual({ ok: false, reason: "LOCKED" });

    const refreshed = await db.prisma.user.findUniqueOrThrow({
      where: { id: user.id },
    });
    expect(refreshed.lockedUntil).not.toBeNull();

    const lockAudit = await db.prisma.auditLog.findFirst({
      where: { action: "pin.lock", entityId: user.id },
    });
    expect(lockAudit).toBeTruthy();
  });
});
