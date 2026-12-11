import argon2 from "argon2";
import type { PrismaClient, User } from "@prisma/client";
import { audit } from "@/lib/audit";
import {
  isPinFormatValid,
  isPinLocked,
  nextPinFailureState,
  resetPinFailureState,
} from "@/server/domain/pin";

export async function hashPin(pin: string): Promise<string> {
  return argon2.hash(pin, { type: argon2.argon2id });
}

export async function verifyPinHash(
  pin: string,
  pinHash: string,
): Promise<boolean> {
  try {
    return await argon2.verify(pinHash, pin);
  } catch {
    return false;
  }
}

export type PinVerifySuccess = {
  ok: true;
  user: Pick<User, "id" | "role" | "firstName" | "lastName" | "phone">;
};

export type PinVerifyFailure = {
  ok: false;
  reason: "DEVICE" | "FORMAT" | "LOCKED" | "INVALID";
};

export async function verifyPinOnDevice(
  db: PrismaClient,
  input: {
    deviceId: string;
    pin: string;
    ip?: string | null;
  },
): Promise<PinVerifySuccess | PinVerifyFailure> {
  const device = await db.device.findFirst({
    where: { id: input.deviceId, isActive: true },
    include: {
      users: {
        include: {
          user: true,
        },
      },
    },
  });

  if (!device) {
    await audit(
      {
        deviceId: input.deviceId,
        ip: input.ip ?? null,
        action: "pin.verify_denied",
        reason: "device_unregistered",
      },
      db,
    );
    return { ok: false, reason: "DEVICE" };
  }

  if (!isPinFormatValid(input.pin)) {
    return { ok: false, reason: "FORMAT" };
  }

  const candidates = device.users
    .map((link) => link.user)
    .filter(
      (u) =>
        u.isActive &&
        !u.deletedAt &&
        u.pinHash &&
        ["WAITER", "CASHIER", "MANAGER", "ADMIN"].includes(u.role),
    );

  for (const user of candidates) {
    if (isPinLocked(user.lockedUntil)) {
      continue;
    }
    if (!user.pinHash) {
      continue;
    }
    const match = await verifyPinHash(input.pin, user.pinHash);
    if (match) {
      const reset = resetPinFailureState();
      await db.user.update({
        where: { id: user.id },
        data: reset,
      });
      await db.device.update({
        where: { id: device.id },
        data: { lastSeenAt: new Date() },
      });
      await audit(
        {
          actorId: user.id,
          deviceId: device.id,
          ip: input.ip ?? null,
          action: "pin.verify_ok",
          entityType: "User",
          entityId: user.id,
        },
        db,
      );
      return {
        ok: true,
        user: {
          id: user.id,
          role: user.role,
          firstName: user.firstName,
          lastName: user.lastName,
          phone: user.phone,
        },
      };
    }
  }

  // Increment failure on all unlocked candidates with a pin (shared pad).
  let lockedAny = false;
  for (const user of candidates) {
    if (isPinLocked(user.lockedUntil)) {
      lockedAny = true;
      continue;
    }
    const next = nextPinFailureState({
      failedPinCount: user.failedPinCount,
      lockedUntil: user.lockedUntil,
    });
    await db.user.update({
      where: { id: user.id },
      data: next,
    });
    if (next.lockedUntil) {
      lockedAny = true;
      await audit(
        {
          actorId: user.id,
          deviceId: device.id,
          ip: input.ip ?? null,
          action: "pin.lock",
          entityType: "User",
          entityId: user.id,
          after: { lockedUntil: next.lockedUntil.toISOString() },
        },
        db,
      );
    }
  }

  await audit(
    {
      deviceId: device.id,
      ip: input.ip ?? null,
      action: "pin.verify_fail",
    },
    db,
  );

  return { ok: false, reason: lockedAny ? "LOCKED" : "INVALID" };
}
