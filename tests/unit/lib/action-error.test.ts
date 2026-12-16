import { Prisma } from "@prisma/client";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { publicActionReason, safeErrorCode } from "@/lib/action-error";
import { createAction } from "@/lib/action";
import { Permission, Role, type AuthUser } from "@/lib/rbac";

describe("publicActionReason", () => {
  it("reconnaît un code métier", () => {
    expect(publicActionReason(new Error("INVALID_PHONE"))).toBe(
      "INVALID_PHONE",
    );
    expect(publicActionReason(new Error("PHONE_TAKEN"))).toBe("PHONE_TAKEN");
    expect(publicActionReason(new Error("BAD_REQUEST"))).toBe("BAD_REQUEST");
  });

  it("traduit une contrainte unique en numéro déjà utilisé", () => {
    const err = new Prisma.PrismaClientKnownRequestError("Unique constraint", {
      code: "P2002",
      clientVersion: "test",
    });
    expect(publicActionReason(err)).toBe("PHONE_TAKEN");
  });

  it("ignore un message inconnu", () => {
    expect(publicActionReason(new Error("secret +237699000000"))).toBeNull();
    expect(publicActionReason("PHONE_TAKEN")).toBeNull();
  });

  it("ne journalise pas le détail Prisma", () => {
    const err = new Prisma.PrismaClientKnownRequestError(
      "Unique constraint failed on the fields: (`phone`)",
      { code: "P2002", clientVersion: "test", meta: { target: ["phone"] } },
    );
    expect(safeErrorCode(err)).toBe("P2002");
    expect(safeErrorCode(new Error("boom"))).toBe("Error");
  });
});

describe("createAction recover", () => {
  const admin: AuthUser = {
    id: "admin-1",
    role: Role.ADMIN,
    isActive: true,
  };

  const action = createAction({
    name: "createUserRecoverTest",
    permission: Permission.USER_MANAGE,
    schema: z.object({ phone: z.string().min(8).max(20) }).strict(),
    getContext: async () => ({ user: admin, ip: null, deviceId: null }),
    handler: async (input) => {
      if (input.phone === "12345678") {
        throw new Error("INVALID_PHONE");
      }
      if (input.phone === "23456789") {
        throw new Prisma.PrismaClientKnownRequestError("Unique constraint", {
          code: "P2002",
          clientVersion: "test",
        });
      }
      throw new Error("database exploded");
    },
    recover: (err) => {
      const reason = publicActionReason(err);
      if (!reason) return undefined;
      return { ok: false as const, reason };
    },
  });

  it("renvoie le motif au lieu de le jeter", async () => {
    await expect(action({ phone: "12345678" })).resolves.toEqual({
      ok: false,
      reason: "INVALID_PHONE",
    });
    await expect(action({ phone: "23456789" })).resolves.toEqual({
      ok: false,
      reason: "PHONE_TAKEN",
    });
  });

  it("renvoie BAD_REQUEST si le schéma refuse l’entrée", async () => {
    await expect(action({ phone: "12", extra: true })).resolves.toEqual({
      ok: false,
      reason: "BAD_REQUEST",
    });
  });

  it("propage une erreur inconnue", async () => {
    await expect(action({ phone: "34567890" })).rejects.toThrow(
      "database exploded",
    );
  });
});
