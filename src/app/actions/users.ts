"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createAction } from "@/lib/action";
import { prisma } from "@/lib/db";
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

export const listUsersAction = createAction({
  name: "listUsers",
  permission: Permission.USER_MANAGE,
  schema: z.object({}).strict(),
  getContext: buildActionContext,
  handler: async () => listStaffUsers(prisma),
});

export const createUserAction = createAction({
  name: "createUser",
  permission: Permission.USER_MANAGE,
  auditAction: "user.created",
  schema: z
    .object({
      phone: z.string().min(8).max(20),
      firstName: z.string().min(1).max(80),
      lastName: z.string().min(1).max(80),
      role: staffRoleSchema,
      pin: pinSchema.optional(),
    })
    .strict(),
  getContext: buildActionContext,
  handler: async (input, ctx) =>
    createStaffUser(prisma, {
      phone: input.phone,
      firstName: input.firstName,
      lastName: input.lastName,
      role: input.role,
      actorId: ctx.user.id,
      actorRole: ctx.user.role,
      ...(input.pin !== undefined ? { pin: input.pin } : {}),
    }),
});

export const updateUserAction = createAction({
  name: "updateUser",
  permission: Permission.USER_MANAGE,
  auditAction: "user.updated",
  schema: z
    .object({
      userId: z.string().min(1),
      firstName: z.string().min(1).max(80).optional(),
      lastName: z.string().min(1).max(80).optional(),
      phone: z.string().min(8).max(20).optional(),
      role: staffRoleSchema.optional(),
      isActive: z.boolean().optional(),
    })
    .strict(),
  getContext: buildActionContext,
  handler: async (input, ctx) =>
    updateStaffUser(prisma, {
      userId: input.userId,
      actorId: ctx.user.id,
      actorRole: ctx.user.role,
      ...(input.firstName !== undefined ? { firstName: input.firstName } : {}),
      ...(input.lastName !== undefined ? { lastName: input.lastName } : {}),
      ...(input.phone !== undefined ? { phone: input.phone } : {}),
      ...(input.role !== undefined ? { role: input.role } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
    }),
});

export const setUserPinAction = createAction({
  name: "setUserPin",
  permission: Permission.USER_MANAGE,
  auditAction: "user.pin_set",
  schema: z
    .object({
      userId: z.string().min(1),
      pin: pinSchema,
    })
    .strict(),
  getContext: buildActionContext,
  handler: async (input, ctx) =>
    setStaffPin(prisma, {
      userId: input.userId,
      pin: input.pin,
      actorId: ctx.user.id,
      actorRole: ctx.user.role,
    }),
});

export const deleteUserAction = createAction({
  name: "deleteUser",
  permission: Permission.USER_MANAGE,
  schema: z.object({ userId: z.string().min(1) }).strict(),
  getContext: buildActionContext,
  handler: async (input, ctx) => {
    const result = await deleteStaffUser(prisma, {
      userId: input.userId,
      actorId: ctx.user.id,
      actorRole: ctx.user.role,
      ip: ctx.ip,
    });
    revalidatePath("/admin/users");
    return result;
  },
});

export const unlockUserAction = createAction({
  name: "unlockUser",
  permission: Permission.USER_MANAGE,
  auditAction: "user.unlocked",
  schema: z.object({ userId: z.string().min(1) }).strict(),
  getContext: buildActionContext,
  handler: async (input, ctx) =>
    unlockStaffUser(prisma, {
      userId: input.userId,
      actorId: ctx.user.id,
      actorRole: ctx.user.role,
    }),
});
