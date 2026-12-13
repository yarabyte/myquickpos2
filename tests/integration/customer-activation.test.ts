import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { resetEnvCache } from "@/lib/env";
import {
  consumeCustomerActivationToken,
  issueCustomerActivationToken,
} from "@/server/services/customer-activation-token";
import { getTestDatabase, type TestDatabase } from "../helpers/db";
import { validEnvFixture } from "../helpers/env";

describe("activation client par lien", () => {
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
    await db.prisma.customerActivationToken.deleteMany();
    await db.prisma.consent.deleteMany();
    await db.prisma.customer.deleteMany();
    await db.prisma.user.deleteMany();
  });

  async function seedCustomer() {
    const user = await db.prisma.user.create({
      data: {
        phone: "+237690000088",
        phoneNumber: "+237690000088",
        firstName: "Ada",
        lastName: "Client",
        role: "CUSTOMER",
        isActive: true,
      },
    });
    const customer = await db.prisma.customer.create({
      data: {
        userId: user.id,
        phone: user.phone,
        firstName: "Ada",
        lastName: "Client",
        source: "STAFF_EXPRESS",
      },
    });
    return { user, customer };
  }

  it("active une seule fois puis refuse le rejeu", async () => {
    const { user, customer } = await seedCustomer();
    const token = await issueCustomerActivationToken(db.prisma, customer.id);
    await expect(
      consumeCustomerActivationToken(db.prisma, token),
    ).resolves.toEqual({ customerId: customer.id, userId: user.id });
    await expect(
      consumeCustomerActivationToken(db.prisma, token),
    ).resolves.toBeNull();
  });

  it("refuse un jeton expiré", async () => {
    const { customer } = await seedCustomer();
    const token = await issueCustomerActivationToken(db.prisma, customer.id);
    await db.prisma.customerActivationToken.updateMany({
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await expect(
      consumeCustomerActivationToken(db.prisma, token),
    ).resolves.toBeNull();
  });
});
