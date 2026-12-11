import type { PrismaClient } from "@prisma/client";
import { audit } from "@/lib/audit";
import {
  assertElevationValid,
  createElevationClaims,
} from "@/server/domain/elevation";
import { verifyPinHash } from "@/server/services/pin";

export async function requestElevation(
  db: PrismaClient,
  input: {
    managerPin: string;
    action: string;
    entityId: string;
    amount?: number | null;
    actorId?: string | null;
    deviceId?: string | null;
    ip?: string | null;
  },
): Promise<{ ok: true; tokenId: string } | { ok: false; reason: string }> {
  // Prefer device-bound managers when a device context is present (H1).
  let candidates: Array<{
    id: string;
    pinHash: string | null;
  }> = [];

  if (input.deviceId) {
    const links = await db.deviceUser.findMany({
      where: { deviceId: input.deviceId },
      include: {
        user: {
          select: {
            id: true,
            pinHash: true,
            role: true,
            isActive: true,
            deletedAt: true,
            lockedUntil: true,
          },
        },
      },
    });
    candidates = links
      .map((l) => l.user)
      .filter(
        (u) =>
          u.isActive &&
          !u.deletedAt &&
          (u.role === "MANAGER" || u.role === "ADMIN") &&
          u.pinHash &&
          (!u.lockedUntil || u.lockedUntil.getTime() <= Date.now()),
      );
  } else {
    candidates = await db.user.findMany({
      where: {
        isActive: true,
        deletedAt: null,
        role: { in: ["MANAGER", "ADMIN"] },
        pinHash: { not: null },
      },
      select: { id: true, pinHash: true },
    });
  }

  let manager = null as { id: string; pinHash: string | null } | null;
  for (const candidate of candidates) {
    if (!candidate.pinHash) continue;
    if (await verifyPinHash(input.managerPin, candidate.pinHash)) {
      manager = candidate;
      break;
    }
  }

  if (!manager) {
    await audit(
      {
        actorId: input.actorId ?? null,
        deviceId: input.deviceId ?? null,
        ip: input.ip ?? null,
        action: "elevation.denied",
        reason: "bad_manager_pin",
      },
      db,
    );
    return { ok: false, reason: "INVALID_PIN" };
  }

  const claims = createElevationClaims({
    action: input.action,
    entityId: input.entityId,
    amount: input.amount ?? null,
  });

  const token = await db.elevationToken.create({
    data: {
      managerId: manager.id,
      action: claims.action,
      entityId: claims.entityId,
      amount: claims.amount,
      expiresAt: claims.expiresAt,
    },
  });

  await audit(
    {
      actorId: input.actorId ?? null,
      validatorId: manager.id,
      deviceId: input.deviceId ?? null,
      ip: input.ip ?? null,
      action: "elevation.granted",
      entityType: "ElevationToken",
      entityId: token.id,
      after: { action: input.action, entityId: input.entityId },
    },
    db,
  );

  return { ok: true, tokenId: token.id };
}

export async function consumeElevation(
  db: PrismaClient,
  input: {
    tokenId: string;
    action: string;
    entityId: string;
    amount?: number | null;
  },
): Promise<{ ok: true; managerId: string } | { ok: false; reason: string }> {
  const token = await db.elevationToken.findUnique({
    where: { id: input.tokenId },
  });

  if (!token) {
    return { ok: false, reason: "NOT_FOUND" };
  }

  try {
    assertElevationValid(
      {
        action: token.action,
        entityId: token.entityId,
        amount: token.amount,
        expiresAt: token.expiresAt,
        usedAt: token.usedAt,
      },
      {
        action: input.action,
        entityId: input.entityId,
        amount: input.amount ?? null,
      },
    );
  } catch (error) {
    return {
      ok: false,
      reason: error instanceof Error ? error.message : "INVALID",
    };
  }

  await db.elevationToken.update({
    where: { id: token.id },
    data: { usedAt: new Date() },
  });

  return { ok: true, managerId: token.managerId };
}
