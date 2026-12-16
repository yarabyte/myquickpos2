"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createAction } from "@/lib/action";
import {
  publicActionReason,
  safeErrorCode,
  type StaffActionReason,
} from "@/lib/action-error";
import { prisma } from "@/lib/db";
import { logger } from "@/lib/logger";
import { Permission, Role } from "@/lib/rbac";
import { buildActionContext } from "@/lib/session";
import {
  createStaffUser,
  deleteStaffUser,
  listStaffUsers,
  setStaffPin,
  unlockStaffUser,
  updateStaffUser,
} from "@/server/services/users";

const staffRoleSchema = z.enum([
  Role.WAITER,
  Role.CASHIER,
  Role.MANAGER,
  Role.ADMIN,
]);

const pinSchema = z.string().regex(/^\d{4}$/, "PIN 4 chiffres");

export type StaffActionResult =
  { ok: true } | { ok: false; reason: StaffActionReason };

function recoverStaff(action: string) {
  return (err: unknown): StaffActionResult | undefined => {
    const reason = publicActionReason(err);
    if (reason) {
      return { ok: false, reason };
    }
    logger.error({ action, code: safeErrorCode(err) }, "staff action failed");
    return undefined;
  };
}

export const listUsersAction = createAction({
  name: "listUsers",
  permission: Permission.USER_MANAGE,
  schema: z.object({}).strict(),
  getContext: buildActionContext,
  handler: async () => listStaffUsers(prisma),
});

const createUserSchema = z
  .object({
    phone: z.string().min(8).max(20),
    firstName: z.string().min(1).max(80),
    lastName: z.string().min(1).max(80),
    role: staffRoleSchema,
    pin: pinSchema.optional(),
  })
  .strict();

export const createUserAction = createAction<
  typeof createUserSchema,
  StaffActionResult
>({
  name: "createUser",
  permission: Permission.USER_MANAGE,
  auditAction: "user.created",
  schema: createUserSchema,
  getContext: buildActionContext,
  recover: recoverStaff("createUser"),
  handler: async (input, ctx) => {
    await createStaffUser(prisma, {
      phone: input.phone,
      firstName: input.firstName,
      lastName: input.lastName,
      role: input.role,
      actorId: ctx.user.id,
      actorRole: ctx.user.role,
      ...(input.pin !== undefined ? { pin: input.pin } : {}),
    });
    revalidatePath("/admin/users");
    return { ok: true };
  },
});

const updateUserSchema = z
  .object({
    userId: z.string().min(1),
    firstName: z.string().min(1).max(80).optional(),
    lastName: z.string().min(1).max(80).optional(),
    phone: z.string().min(8).max(20).optional(),
    role: staffRoleSchema.optional(),
    isActive: z.boolean().optional(),
  })
  .strict();

export const updateUserAction = createAction<
  typeof updateUserSchema,
  StaffActionResult
>({
  name: "updateUser",
  permission: Permission.USER_MANAGE,
  auditAction: "user.updated",
  schema: updateUserSchema,
  getContext: buildActionContext,
  recover: recoverStaff("updateUser"),
  handler: async (input, ctx) => {
    await updateStaffUser(prisma, {
      userId: input.userId,
      actorId: ctx.user.id,
      actorRole: ctx.user.role,
      ...(input.firstName !== undefined ? { firstName: input.firstName } : {}),
      ...(input.lastName !== undefined ? { lastName: input.lastName } : {}),
      ...(input.phone !== undefined ? { phone: input.phone } : {}),
      ...(input.role !== undefined ? { role: input.role } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
    });
    revalidatePath("/admin/users");
    return { ok: true };
  },
});

const setUserPinSchema = z
  .object({
    userId: z.string().min(1),
    pin: pinSchema,
  })
  .strict();

export const setUserPinAction = createAction<
  typeof setUserPinSchema,
  StaffActionResult
>({
  name: "setUserPin",
  permission: Permission.USER_MANAGE,
  auditAction: "user.pin_set",
  schema: setUserPinSchema,
  getContext: buildActionContext,
  recover: recoverStaff("setUserPin"),
  handler: async (input, ctx) => {
    await setStaffPin(prisma, {
      userId: input.userId,
      pin: input.pin,
      actorId: ctx.user.id,
      actorRole: ctx.user.role,
    });
    return { ok: true };
  },
});

const deleteUserSchema = z.object({ userId: z.string().min(1) }).strict();

export const deleteUserAction = createAction<
  typeof deleteUserSchema,
  StaffActionResult
>({
  name: "deleteUser",
  permission: Permission.USER_MANAGE,
  schema: deleteUserSchema,
  getContext: buildActionContext,
  recover: recoverStaff("deleteUser"),
  handler: async (input, ctx) => {
    await deleteStaffUser(prisma, {
      userId: input.userId,
      actorId: ctx.user.id,
      actorRole: ctx.user.role,
      ip: ctx.ip,
    });
    revalidatePath("/admin/users");
    return { ok: true };
  },
});

const unlockUserSchema = z.object({ userId: z.string().min(1) }).strict();

export const unlockUserAction = createAction<
  typeof unlockUserSchema,
  StaffActionResult
>({
  name: "unlockUser",
  permission: Permission.USER_MANAGE,
  auditAction: "user.unlocked",
  schema: unlockUserSchema,
  getContext: buildActionContext,
  recover: recoverStaff("unlockUser"),
  handler: async (input, ctx) => {
    await unlockStaffUser(prisma, {
      userId: input.userId,
      actorId: ctx.user.id,
      actorRole: ctx.user.role,
    });
    revalidatePath("/admin/users");
    return { ok: true };
  },
});
