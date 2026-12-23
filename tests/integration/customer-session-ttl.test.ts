import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { applySessionLifetime } from "@/lib/session";
import { CUSTOMER_SESSION_MAX_AGE_SEC } from "@/server/domain/session-ttl";
import {
  getTestDatabase,
  resetPosTables,
  type TestDatabase,
} from "../helpers/db";
import { validEnvFixture } from "../helpers/env";
import { getEnv, resetEnvCache } from "@/lib/env";

describe("persistance de session client", () => {
  let db: TestDatabase;

  beforeAll(async () => {
    for (const [k, v] of Object.entries(validEnvFixture())) {
      process.env[k] = v;
    }
    resetEnvCache();
    getEnv();
    db = await getTestDatabase();
  }, 180_000);

  afterAll(async () => {
    await db?.stop();
  });

  beforeEach(async () => {
    await resetPosTables(db.prisma);
    await db.prisma.session.deleteMany();
    await db.prisma.customer.deleteMany();
    await db.prisma.user.deleteMany({ where: { role: "CUSTOMER" } });
  });

  it("prolonge une session client encore valide au-delà de 12 heures", async () => {
    const user = await db.prisma.user.create({
      data: {
        phone: "+237690000071",
        phoneNumber: "+237690000071",
        firstName: "Awa",
        lastName: "Ngo",
        role: "CUSTOMER",
      },
    });
    const createdAt = new Date(Date.now() - 13 * 60 * 60 * 1000);
    const session = await db.prisma.session.create({
      data: {
        userId: user.id,
        token: "customer-session-token-ttl",
        createdAt,
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      },
    });

    const expiresAt = await applySessionLifetime(
      db.prisma,
      session.token,
      true,
    );
    const stored = await db.prisma.session.findUniqueOrThrow({
      where: { id: session.id },
    });

    expect(expiresAt.getTime()).toBe(stored.expiresAt.getTime());
    expect(stored.expiresAt.getTime() - Date.now()).toBeGreaterThan(
      (CUSTOMER_SESSION_MAX_AGE_SEC - 60) * 1000,
    );
  });

  it("laisse la session staff à 12 heures", async () => {
    const user = await db.prisma.user.create({
      data: {
        phone: "+237690000072",
        phoneNumber: "+237690000072",
        firstName: "Jean",
        lastName: "Staff",
        role: "CASHIER",
      },
    });
    const session = await db.prisma.session.create({
      data: {
        userId: user.id,
        token: "staff-session-token-ttl",
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      },
    });

    await applySessionLifetime(db.prisma, session.token, false);
    const stored = await db.prisma.session.findUniqueOrThrow({
      where: { id: session.id },
    });
    const remainingMs = stored.expiresAt.getTime() - Date.now();
    expect(remainingMs).toBeGreaterThan(11 * 60 * 60 * 1000);
    expect(remainingMs).toBeLessThanOrEqual(12 * 60 * 60 * 1000 + 5_000);
  });
});
