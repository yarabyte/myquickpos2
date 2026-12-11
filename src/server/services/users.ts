import type { PrismaClient, Role as PrismaRole } from "@prisma/client";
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
