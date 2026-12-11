import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { actionRegistry } from "@/app/actions/index";
import { applyDiscountAction } from "@/app/actions/payments";
import { resetEnvCache } from "@/lib/env";
import { Role } from "@/lib/rbac";
import {
  consumeElevation,
  requestElevation,
} from "@/server/services/elevation";
import { hashPin } from "@/server/services/pin";
import { getTestDatabase, type TestDatabase } from "../helpers/db";
import { validEnvFixture } from "../helpers/env";

describe("élévation et RBAC actions", () => {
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
    await db.prisma.elevationToken.deleteMany();
    await db.prisma.user.deleteMany();
  });

  it("refuse discount.apply sans jeton valide", async () => {
    const consumed = await consumeElevation(db.prisma, {
      tokenId: "missing",
      action: "discount.apply",
      entityId: "order-1",
      amount: 100,
    });
    expect(consumed.ok).toBe(false);
  });

  it("accorde puis consomme un jeton d'élévation", async () => {
    const pinHash = await hashPin("9999");
    await db.prisma.user.create({
      data: {
        phone: "+237690000040",
        firstName: "Meg",
        lastName: "Manager",
        role: "MANAGER",
        name: "Meg Manager",
        pinHash,
      },
    });

    const granted = await requestElevation(db.prisma, {
      managerPin: "9999",
      action: "discount.apply",
      entityId: "order-1",
      amount: 500,
    });
    expect(granted.ok).toBe(true);
    if (!granted.ok) return;

    const once = await consumeElevation(db.prisma, {
      tokenId: granted.tokenId,
      action: "discount.apply",
      entityId: "order-1",
      amount: 500,
    });
    expect(once.ok).toBe(true);

    const twice = await consumeElevation(db.prisma, {
      tokenId: granted.tokenId,
      action: "discount.apply",
      entityId: "order-1",
      amount: 500,
    });
    expect(twice.ok).toBe(false);
  });

  it("applyDiscountAction déclare une permission", () => {
    expect(applyDiscountAction.meta.registered).toBe(true);
    expect(applyDiscountAction.meta.permission).toBe("discount.apply");
  });

  it("toutes les actions enregistrées ont une permission (deny by default)", () => {
    expect(actionRegistry.length).toBeGreaterThan(0);
    for (const entry of actionRegistry) {
      expect(entry.meta.registered).toBe(true);
      expect(entry.meta.permission).toBeTruthy();
    }
  });

  it("matrice : waiter n'approuve pas", async () => {
    const { can, Permission } = await import("@/lib/rbac");
    expect(
      can(
        { id: "1", role: Role.WAITER, isActive: true },
        Permission.DISCOUNT_APPROVE,
      ),
    ).toBe(false);
  });
});
