import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getEnv, resetEnvCache } from "@/lib/env";
import { resolveCampaignAudience } from "@/server/services/campaigns";
import { getTestDatabase, type TestDatabase } from "../helpers/db";
import { validEnvFixture } from "../helpers/env";

describe("segmentation campagne", () => {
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
    await db.prisma.consent.deleteMany();
    await db.prisma.customer.deleteMany();
  });

  it("n'inclut jamais un client sans consentement marketing", async () => {
    await db.prisma.customer.create({
      data: {
        phone: "+237690000010",
        firstName: "Sans",
        lastName: "Optin",
        tags: ["vip"],
      },
    });
    const withConsent = await db.prisma.customer.create({
      data: {
        phone: "+237690000011",
        firstName: "Avec",
        lastName: "Optin",
        tags: ["vip"],
        consents: {
          create: {
            type: "MARKETING",
            granted: true,
            version: "1",
            source: "SIGNUP",
          },
        },
      },
    });

    const audience = await resolveCampaignAudience(db.prisma, {
      tags: ["vip"],
    });
    expect(audience.map((a) => a.id)).toEqual([withConsent.id]);
  });
});
