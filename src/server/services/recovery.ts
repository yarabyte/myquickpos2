import argon2 from "argon2";
import { randomBytes } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { audit } from "@/lib/audit";

export function generateRecoveryCodes(count = 10): string[] {
  return Array.from({ length: count }, () =>
    randomBytes(5).toString("hex").toUpperCase(),
  );
}

export async function storeRecoveryCodes(
  db: PrismaClient,
  userId: string,
  codes: string[],
): Promise<void> {
  const hashes = await Promise.all(
    codes.map((code) => argon2.hash(code, { type: argon2.argon2id })),
  );
  await db.recoveryCode.createMany({
    data: hashes.map((codeHash) => ({ userId, codeHash })),
  });
}

export async function consumeRecoveryCode(
  db: PrismaClient,
  input: { phone: string; code: string; ip?: string | null },
): Promise<{ ok: true; userId: string } | { ok: false }> {
  const user = await db.user.findFirst({
    where: {
      phone: input.phone,
      role: "ADMIN",
      isActive: true,
      deletedAt: null,
    },
    include: { recoveryCodes: { where: { usedAt: null } } },
  });

  if (!user) {
    return { ok: false };
  }

  for (const row of user.recoveryCodes) {
    const match = await argon2
      .verify(row.codeHash, input.code)
      .catch(() => false);
    if (match) {
      await db.recoveryCode.update({
        where: { id: row.id },
        data: { usedAt: new Date() },
      });
      await audit(
        {
          actorId: user.id,
          ip: input.ip ?? null,
          action: "auth.recovery_ok",
          entityType: "User",
          entityId: user.id,
        },
        db,
      );
      return { ok: true, userId: user.id };
    }
  }

  await audit(
    {
      ip: input.ip ?? null,
      action: "auth.recovery_fail",
      reason: "invalid_code",
    },
    db,
  );
  return { ok: false };
}
