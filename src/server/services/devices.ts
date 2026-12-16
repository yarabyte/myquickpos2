import type { DeviceKind, PrismaClient } from "@prisma/client";
import { audit } from "@/lib/audit";
import { generateOpaqueToken, hashToken } from "@/lib/crypto-token";

export const DEVICE_PAIRING_TTL_MS = 10 * 60 * 1000;
export const DEVICE_COOKIE = "mq_device";

export async function createDevicePairing(
  db: PrismaClient,
  input: {
    name: string;
    kind: DeviceKind;
    actorId: string;
    ip?: string | null;
  },
): Promise<{ pairingId: string; code: string; expiresAt: Date }> {
  const code = generateOpaqueToken(24);
  const expiresAt = new Date(Date.now() + DEVICE_PAIRING_TTL_MS);
  const pairing = await db.devicePairing.create({
    data: {
      name: input.name,
      kind: input.kind,
      codeHash: hashToken(code),
      expiresAt,
    },
  });

  await audit(
    {
      actorId: input.actorId,
      ip: input.ip ?? null,
      action: "device.pairing_created",
      entityType: "DevicePairing",
      entityId: pairing.id,
      after: { name: input.name, kind: input.kind },
    },
    db,
  );

  return { pairingId: pairing.id, code, expiresAt };
}

export async function completeDevicePairing(
  db: PrismaClient,
  input: { code: string; ip?: string | null },
): Promise<
  | { ok: true; deviceId: string; deviceToken: string }
  | { ok: false; reason: "INVALID" | "EXPIRED" | "USED" }
> {
  const codeHash = hashToken(input.code);
  const match = await db.devicePairing.findFirst({
    where: { codeHash },
  });

  if (!match) {
    return { ok: false, reason: "INVALID" };
  }
  if (match.usedAt) {
    return { ok: false, reason: "USED" };
  }
  if (match.expiresAt <= new Date()) {
    return { ok: false, reason: "EXPIRED" };
  }

  const deviceToken = generateOpaqueToken(32);
  const device = await db.$transaction(async (tx) => {
    const created = await tx.device.create({
      data: {
        name: match.name,
        kind: match.kind,
        tokenHash: hashToken(deviceToken),
        lastSeenAt: new Date(),
      },
    });
    await tx.devicePairing.update({
      where: { id: match.id },
      data: { usedAt: new Date(), deviceId: created.id },
    });
    return created;
  });

  await audit(
    {
      deviceId: device.id,
      ip: input.ip ?? null,
      action: "device.paired",
      entityType: "Device",
      entityId: device.id,
    },
    db,
  );

  return { ok: true, deviceId: device.id, deviceToken };
}

export async function resolveDeviceByToken(
  db: PrismaClient,
  token: string,
): Promise<{ id: string; name: string; kind: DeviceKind } | null> {
  const tokenHash = hashToken(token);
  const device = await db.device.findFirst({
    where: { tokenHash, isActive: true },
  });
  if (!device) return null;
  return { id: device.id, name: device.name, kind: device.kind };
}

/**
 * Issue a print-agent token (shown once). Does not rotate the device auth cookie.
 * Configure PRINT_AGENT_TOKEN with this value and paste it on the POS caisse UI.
 */
export async function issuePrintAgentToken(
  db: PrismaClient,
  input: {
    deviceId: string;
    actorId: string;
    ip?: string | null;
  },
): Promise<
  { ok: true; printToken: string } | { ok: false; reason: "NOT_FOUND" }
> {
  const device = await db.device.findFirst({
    where: { id: input.deviceId, isActive: true },
  });
  if (!device) {
    return { ok: false, reason: "NOT_FOUND" };
  }
  const printToken = generateOpaqueToken(32);
  await audit(
    {
      actorId: input.actorId,
      deviceId: device.id,
      ip: input.ip ?? null,
      action: "device.print_token_issued",
      entityType: "Device",
      entityId: device.id,
    },
    db,
  );
  return { ok: true, printToken };
}

/**
 * Two one-time relay tokens. They are not stored: copy them into the
 * print-agent environment and into the cashier screen.
 */
export async function issueLanHubTokens(
  db: PrismaClient,
  input: {
    deviceId: string;
    actorId: string;
    ip?: string | null;
  },
): Promise<
  | { ok: true; cashierToken: string; tabletToken: string }
  | { ok: false; reason: "NOT_FOUND" }
> {
  const device = await db.device.findFirst({
    where: { id: input.deviceId, isActive: true, kind: "POS" },
  });
  if (!device) {
    return { ok: false, reason: "NOT_FOUND" };
  }
  const cashierToken = generateOpaqueToken(32);
  let tabletToken = generateOpaqueToken(32);
  while (tabletToken === cashierToken) {
    tabletToken = generateOpaqueToken(32);
  }
  await audit(
    {
      actorId: input.actorId,
      deviceId: device.id,
      ip: input.ip ?? null,
      action: "device.lan_tokens_issued",
      entityType: "Device",
      entityId: device.id,
    },
    db,
  );
  return { ok: true, cashierToken, tabletToken };
}

export async function renameDevice(
  db: PrismaClient,
  input: {
    deviceId: string;
    name: string;
    actorId: string;
    ip?: string | null;
  },
): Promise<
  { ok: true; id: string; name: string } | { ok: false; reason: "NOT_FOUND" }
> {
  const device = await db.device.findFirst({
    where: { id: input.deviceId, isActive: true },
  });
  if (!device) {
    return { ok: false, reason: "NOT_FOUND" };
  }
  const name = input.name.trim();
  if (!name) {
    throw new Error("BAD_REQUEST");
  }
  const updated = await db.device.update({
    where: { id: device.id },
    data: { name },
    select: { id: true, name: true },
  });
  await audit(
    {
      actorId: input.actorId,
      deviceId: device.id,
      ip: input.ip ?? null,
      action: "device.renamed",
      entityType: "Device",
      entityId: device.id,
      before: { name: device.name },
      after: { name: updated.name },
    },
    db,
  );
  return { ok: true, id: updated.id, name: updated.name };
}

export async function assignUsersToDevice(
  db: PrismaClient,
  input: {
    deviceId: string;
    userIds: string[];
    actorId: string;
    ip?: string | null;
  },
): Promise<{ ok: true } | { ok: false; reason: "NOT_FOUND" }> {
  const device = await db.device.findFirst({
    where: { id: input.deviceId, isActive: true },
  });
  if (!device) {
    return { ok: false, reason: "NOT_FOUND" };
  }

  const users = await db.user.findMany({
    where: {
      id: { in: input.userIds },
      isActive: true,
      deletedAt: null,
      role: { in: ["WAITER", "CASHIER", "MANAGER", "ADMIN"] },
    },
  });

  await db.$transaction(async (tx) => {
    await tx.deviceUser.deleteMany({ where: { deviceId: input.deviceId } });
    if (users.length > 0) {
      await tx.deviceUser.createMany({
        data: users.map((u) => ({
          deviceId: input.deviceId,
          userId: u.id,
        })),
      });
    }
  });

  await audit(
    {
      actorId: input.actorId,
      deviceId: input.deviceId,
      ip: input.ip ?? null,
      action: "device.users_assigned",
      entityType: "Device",
      entityId: input.deviceId,
      after: { userIds: users.map((u) => u.id) },
    },
    db,
  );

  return { ok: true };
}

/**
 * Permanently remove a device: invalidates auth (row deleted) and clears PIN users.
 * Pairing history is kept with deviceId nulled.
 */
export async function deleteDevice(
  db: PrismaClient,
  input: {
    deviceId: string;
    actorId: string;
    ip?: string | null;
  },
): Promise<{ ok: true } | { ok: false; reason: "NOT_FOUND" }> {
  const device = await db.device.findUnique({
    where: { id: input.deviceId },
  });
  if (!device) {
    return { ok: false, reason: "NOT_FOUND" };
  }

  await audit(
    {
      actorId: input.actorId,
      deviceId: device.id,
      ip: input.ip ?? null,
      action: "device.deleted",
      entityType: "Device",
      entityId: device.id,
      before: {
        name: device.name,
        kind: device.kind,
        isActive: device.isActive,
      },
    },
    db,
  );

  await db.$transaction(async (tx) => {
    await tx.devicePairing.updateMany({
      where: { deviceId: input.deviceId },
      data: { deviceId: null },
    });
    await tx.deviceUser.deleteMany({ where: { deviceId: input.deviceId } });
    await tx.device.delete({ where: { id: input.deviceId } });
  });

  return { ok: true };
}
