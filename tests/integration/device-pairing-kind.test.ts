import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { resetEnvCache } from "@/lib/env";
import {
  completeDevicePairing,
  createDevicePairing,
} from "@/server/services/devices";
import { hashPin } from "@/server/services/pin";
import {
  getTestDatabase,
  resetPosTables,
  type TestDatabase,
} from "../helpers/db";
import { validEnvFixture } from "../helpers/env";

describe("appairage types d’appareil", () => {
  let db: TestDatabase;
  let adminId: string;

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

    const admin = await p.user.create({
      data: {
        phone: `+2376000${String(Date.now()).slice(-6)}`,
        firstName: "Admin",
        lastName: "Test",
        role: "ADMIN",
        pinHash: await hashPin("1234"),
      },
    });
    adminId = admin.id;
  });

  it("crée un appareil Admin à partir du code d’appairage", async () => {
    const pairing = await createDevicePairing(db.prisma, {
      name: "Bureau admin",
      kind: "ADMIN",
      actorId: adminId,
    });

    const result = await completeDevicePairing(db.prisma, {
      code: pairing.code,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const device = await db.prisma.device.findUniqueOrThrow({
      where: { id: result.deviceId },
    });
    expect(device.kind).toBe("ADMIN");
    expect(device.name).toBe("Bureau admin");
  });

  it("crée un appareil Manager à partir du code d’appairage", async () => {
    const pairing = await createDevicePairing(db.prisma, {
      name: "Poste manager",
      kind: "MANAGER",
      actorId: adminId,
    });

    const result = await completeDevicePairing(db.prisma, {
      code: pairing.code,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const device = await db.prisma.device.findUniqueOrThrow({
      where: { id: result.deviceId },
    });
    expect(device.kind).toBe("MANAGER");
  });
});
