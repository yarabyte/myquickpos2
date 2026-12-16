import type { PrismaClient, Role as PrismaRole } from "@prisma/client";
import { audit } from "@/lib/audit";
import { normalizePhone } from "@/lib/phone";
import { phoneFieldsForUser } from "@/lib/user-phone";
import { Role, type Role as AppRole } from "@/lib/rbac";
import { isPinFormatValid } from "@/server/domain/pin";
import { hashPin } from "@/server/services/pin";

const STAFF_ROLES: AppRole[] = [
  Role.WAITER,
  Role.CASHIER,
  Role.MANAGER,
  Role.ADMIN,
];

export function isStaffRole(role: string): role is AppRole {
  return (STAFF_ROLES as string[]).includes(role);
}

/** Manager may manage WAITER/CASHIER/MANAGER ; only ADMIN may manage ADMIN. */
export function canAssignRole(
  actorRole: AppRole,
  targetRole: AppRole,
): boolean {
  if (!isStaffRole(targetRole)) return false;
  if (actorRole === Role.ADMIN) return true;
  if (actorRole === Role.MANAGER) {
    return targetRole !== Role.ADMIN;
  }
  return false;
}

export type StaffDeleteBlock =
  "FORBIDDEN_ROLE" | "CANNOT_DELETE_SELF" | "LAST_ADMIN";

/** Why a staff delete must be refused, or null when allowed. */
export function staffDeleteBlockReason(input: {
  actorId: string;
  actorRole: AppRole;
  targetId: string;
  targetRole: AppRole;
  targetIsActive: boolean;
  otherActiveAdmins: number;
}): StaffDeleteBlock | null {
  if (input.actorRole !== Role.ADMIN && input.targetRole === Role.ADMIN) {
    return "FORBIDDEN_ROLE";
  }
  if (!canAssignRole(input.actorRole, input.targetRole)) {
    return "FORBIDDEN_ROLE";
  }
  if (input.actorId === input.targetId) {
    return "CANNOT_DELETE_SELF";
  }
  if (
    input.targetRole === Role.ADMIN &&
    input.targetIsActive &&
    input.otherActiveAdmins === 0
  ) {
    return "LAST_ADMIN";
  }
  return null;
}

export async function listStaffUsers(db: PrismaClient) {
  return db.user
    .findMany({
      where: {
        deletedAt: null,
        role: { in: STAFF_ROLES as PrismaRole[] },
      },
      orderBy: [{ role: "asc" }, { firstName: "asc" }, { lastName: "asc" }],
      select: {
        id: true,
        phone: true,
        firstName: true,
        lastName: true,
        role: true,
        isActive: true,
        pinHash: true,
        failedPinCount: true,
        lockedUntil: true,
        createdAt: true,
        updatedAt: true,
      },
    })
    .then((rows) =>
      rows.map(({ pinHash, ...rest }) => ({
        ...rest,
        hasPin: Boolean(pinHash),
      })),
    );
}

export async function createStaffUser(
  db: PrismaClient,
  input: {
    phone: string;
    firstName: string;
    lastName: string;
    role: AppRole;
    pin?: string;
    actorId: string;
    actorRole: AppRole;
  },
) {
  if (!canAssignRole(input.actorRole, input.role)) {
    throw new Error("FORBIDDEN_ROLE");
  }
  const phone = normalizePhone(input.phone);
  if (!phone) {
    throw new Error("INVALID_PHONE");
  }
  if (input.pin !== undefined && !isPinFormatValid(input.pin)) {
    throw new Error("INVALID_PIN");
  }

  const existing = await db.user.findFirst({
    where: {
      OR: [{ phone }, { phoneNumber: phone }],
      deletedAt: null,
    },
  });
  if (existing) {
    throw new Error("PHONE_TAKEN");
  }

  const pinHash =
    input.pin !== undefined ? await hashPin(input.pin) : undefined;

  return db.user.create({
    data: {
      ...phoneFieldsForUser(phone),
      firstName: input.firstName.trim(),
      lastName: input.lastName.trim(),
      name: `${input.firstName.trim()} ${input.lastName.trim()}`.trim(),
      role: input.role as PrismaRole,
      isActive: true,
      ...(pinHash ? { pinHash } : {}),
    },
    select: {
      id: true,
      phone: true,
      firstName: true,
      lastName: true,
      role: true,
      isActive: true,
    },
  });
}

export async function updateStaffUser(
  db: PrismaClient,
  input: {
    userId: string;
    firstName?: string;
    lastName?: string;
    phone?: string;
    role?: AppRole;
    isActive?: boolean;
    actorId: string;
    actorRole: AppRole;
  },
) {
  const target = await db.user.findFirst({
    where: { id: input.userId, deletedAt: null },
  });
  if (!target || !isStaffRole(target.role)) {
    throw new Error("NOT_FOUND");
  }

  if (input.role !== undefined && !canAssignRole(input.actorRole, input.role)) {
    throw new Error("FORBIDDEN_ROLE");
  }
  if (input.actorRole !== Role.ADMIN && target.role === Role.ADMIN) {
    throw new Error("FORBIDDEN_ROLE");
  }

  let nextPhone: string | undefined;
  if (input.phone !== undefined) {
    const phone = normalizePhone(input.phone);
    if (!phone) {
      throw new Error("INVALID_PHONE");
    }
    if (phone !== target.phone) {
      const taken = await db.user.findFirst({
        where: {
          deletedAt: null,
          id: { not: target.id },
          OR: [{ phone }, { phoneNumber: phone }],
        },
        select: { id: true },
      });
      if (taken) {
        throw new Error("PHONE_TAKEN");
      }
      nextPhone = phone;
    }
  }

  if (input.isActive === false && input.userId === input.actorId) {
    throw new Error("CANNOT_DISABLE_SELF");
  }

  if (
    input.isActive === false &&
    target.role === Role.ADMIN &&
    target.isActive
  ) {
    const otherAdmins = await db.user.count({
      where: {
        role: Role.ADMIN,
        isActive: true,
        deletedAt: null,
        id: { not: target.id },
      },
    });
    if (otherAdmins === 0) {
      throw new Error("LAST_ADMIN");
    }
  }

  if (
    input.role !== undefined &&
    input.role !== Role.ADMIN &&
    target.role === Role.ADMIN &&
    target.isActive
  ) {
    const otherAdmins = await db.user.count({
      where: {
        role: Role.ADMIN,
        isActive: true,
        deletedAt: null,
        id: { not: target.id },
      },
    });
    if (otherAdmins === 0) {
      throw new Error("LAST_ADMIN");
    }
  }

  return db.user.update({
    where: { id: target.id },
    data: {
      ...(input.firstName !== undefined
        ? { firstName: input.firstName.trim() }
        : {}),
      ...(input.lastName !== undefined
        ? { lastName: input.lastName.trim() }
        : {}),
      ...(input.firstName !== undefined || input.lastName !== undefined
        ? {
            name: `${(input.firstName ?? target.firstName).trim()} ${(input.lastName ?? target.lastName).trim()}`.trim(),
          }
        : {}),
      ...(nextPhone !== undefined ? phoneFieldsForUser(nextPhone) : {}),
      ...(input.role !== undefined ? { role: input.role as PrismaRole } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
    },
    select: {
      id: true,
      phone: true,
      firstName: true,
      lastName: true,
      role: true,
      isActive: true,
    },
  });
}

export async function setStaffPin(
  db: PrismaClient,
  input: {
    userId: string;
    pin: string;
    actorId: string;
    actorRole: AppRole;
  },
) {
  if (!isPinFormatValid(input.pin)) {
    throw new Error("INVALID_PIN");
  }
  const target = await db.user.findFirst({
    where: { id: input.userId, deletedAt: null },
  });
  if (!target || !isStaffRole(target.role)) {
    throw new Error("NOT_FOUND");
  }
  if (
    input.actorRole !== Role.ADMIN &&
    (target.role === Role.ADMIN ||
      !canAssignRole(input.actorRole, target.role as AppRole))
  ) {
    throw new Error("FORBIDDEN_ROLE");
  }

  const pinHash = await hashPin(input.pin);
  return db.user.update({
    where: { id: target.id },
    data: {
      pinHash,
      failedPinCount: 0,
      lockedUntil: null,
    },
    select: { id: true },
  });
}

export async function unlockStaffUser(
  db: PrismaClient,
  input: {
    userId: string;
    actorId: string;
    actorRole: AppRole;
  },
) {
  const target = await db.user.findFirst({
    where: { id: input.userId, deletedAt: null },
  });
  if (!target || !isStaffRole(target.role)) {
    throw new Error("NOT_FOUND");
  }
  if (
    input.actorRole !== Role.ADMIN &&
    (target.role === Role.ADMIN ||
      !canAssignRole(input.actorRole, target.role as AppRole))
  ) {
    throw new Error("FORBIDDEN_ROLE");
  }

  return db.user.update({
    where: { id: target.id },
    data: { failedPinCount: 0, lockedUntil: null },
    select: { id: true, lockedUntil: true, failedPinCount: true },
  });
}

/**
 * Logical delete: hide the account, revoke sessions and PIN access,
 * free the phone so it can be reused. Tickets keep the user id.
 */
export async function deleteStaffUser(
  db: PrismaClient,
  input: {
    userId: string;
    actorId: string;
    actorRole: AppRole;
    ip?: string | null;
  },
) {
  const target = await db.user.findFirst({
    where: { id: input.userId, deletedAt: null },
  });
  if (!target || !isStaffRole(target.role)) {
    throw new Error("NOT_FOUND");
  }

  const otherActiveAdmins =
    target.role === Role.ADMIN
      ? await db.user.count({
          where: {
            role: Role.ADMIN,
            isActive: true,
            deletedAt: null,
            id: { not: target.id },
          },
        })
      : 0;

  const block = staffDeleteBlockReason({
    actorId: input.actorId,
    actorRole: input.actorRole,
    targetId: target.id,
    targetRole: target.role as AppRole,
    targetIsActive: target.isActive,
    otherActiveAdmins,
  });
  if (block) {
    throw new Error(block);
  }

  const tombstone = `deleted:${target.id}`;

  await audit(
    {
      actorId: input.actorId,
      ip: input.ip ?? null,
      action: "user.deleted",
      entityType: "User",
      entityId: target.id,
      before: {
        firstName: target.firstName,
        lastName: target.lastName,
        role: target.role,
        isActive: target.isActive,
      },
    },
    db,
  );

  await db.$transaction(async (tx) => {
    await tx.session.deleteMany({ where: { userId: target.id } });
    await tx.deviceUser.deleteMany({ where: { userId: target.id } });
    await tx.recoveryCode.deleteMany({ where: { userId: target.id } });
    await tx.user.update({
      where: { id: target.id },
      data: {
        ...phoneFieldsForUser(tombstone),
        email: null,
        isActive: false,
        pinHash: null,
        failedPinCount: 0,
        lockedUntil: null,
        deletedAt: new Date(),
      },
    });
  });

  return { ok: true as const };
}
