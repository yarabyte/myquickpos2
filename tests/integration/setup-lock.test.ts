import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { resetEnvCache } from "@/lib/env";
import {
  SetupAlreadyCompletedError,
  completeSetup,
} from "@/server/services/setup";
import { getTestDatabase, type TestDatabase } from "../helpers/db";
import { validEnvFixture } from "../helpers/env";

describe("installation", () => {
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
    await db.prisma.recoveryCode.deleteMany();
    await db.prisma.user.deleteMany();
    await db.prisma.settings.deleteMany();
  });

  it("/setup logique : inaccessible après installation", async () => {
    const first = await completeSetup(db.prisma, {
      adminPhone: "+237690000050",
      adminFirstName: "Admin",
      adminLastName: "One",
      adminPin: "1234",
      name: "Chez Test",
      primary: "#111111",
      secondary: "#eeeeee",
      accent: "#2563eb",
    });
    expect(first.recoveryCodes).toHaveLength(10);

    await expect(
      completeSetup(db.prisma, {
        adminPhone: "+237690000051",
        adminFirstName: "Admin",
        adminLastName: "Two",
        adminPin: "1234",
        name: "Autre",
        primary: "#111111",
        secondary: "#eeeeee",
        accent: "#2563eb",
      }),
    ).rejects.toBeInstanceOf(SetupAlreadyCompletedError);

    const settings = await db.prisma.settings.findUniqueOrThrow({
      where: { id: "default" },
    });
    expect(settings.installCompletedAt).not.toBeNull();
  });
});
