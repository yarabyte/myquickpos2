"use server";

import { z } from "zod";
import { createAction } from "@/lib/action";
import { prisma } from "@/lib/db";
import { Permission } from "@/lib/rbac";
import { buildActionContext } from "@/lib/session";
import {
  applyVoucherToOrder,
  attachCustomerToOrder,
  detachCustomerFromOrder,
} from "@/server/services/orders";
import {
  activateReservedVoucherAtCash,
  extendVoucher,
  resolveVoucherPublic,
  sellPrepaidVouchers,
} from "@/server/services/vouchers";

export const attachCustomerToOrderAction = createAction({
  name: "attachCustomerToOrder",
  permission: Permission.CUSTOMER_MANAGE,
  schema: z
    .object({
      orderId: z.string().min(1),
      customerId: z.string().min(1),
      expectedVersion: z.number().int().min(1),
    })
    .strict(),
  getContext: buildActionContext,
  handler: async (input) => attachCustomerToOrder(prisma, input),
});

export const detachCustomerFromOrderAction = createAction({
  name: "detachCustomerFromOrder",
  permission: Permission.CUSTOMER_MANAGE,
  schema: z
    .object({
      orderId: z.string().min(1),
      expectedVersion: z.number().int().min(1),
    })
    .strict(),
  getContext: buildActionContext,
  handler: async (input) => detachCustomerFromOrder(prisma, input),
});

export const applyVoucherToOrderAction = createAction({
  name: "applyVoucherToOrder",
  permission: Permission.VOUCHER_REDEEM,
  auditAction: "voucher.apply_to_order",
  schema: z
    .object({
      orderId: z.string().min(1),
      publicToken: z.string().min(6).max(500),
      expectedVersion: z.number().int().min(1),
    })
    .strict(),
  getContext: buildActionContext,
  handler: async (input) => {
    try {
      const applied = await applyVoucherToOrder(prisma, input);
      return { ok: true as const, ...applied };
    } catch (error) {
      const reason = error instanceof Error ? error.message : "ERROR";
      if (
        reason === "VOUCHER_NOT_FOUND" ||
        reason === "VOUCHER_EXPIRED" ||
        reason === "VOUCHER_ALREADY_USED" ||
        reason === "VOUCHER_ALREADY_APPLIED" ||
        reason === "VOUCHER_NOT_REDEEMABLE" ||
        reason === "TRANSFER_EXPIRED" ||
        reason === "TRANSFER_RACE" ||
        reason === "NOT_FOUND" ||
        reason === "INVALID_TRANSITION"
      ) {
        return { ok: false as const, reason };
      }
      throw error;
    }
  },
});

export const sellPrepaidVouchersAction = createAction({
  name: "sellPrepaidVouchers",
  permission: Permission.VOUCHER_SELL,
  auditAction: "voucher.sell_prepaid",
  schema: z
    .object({
      productId: z.string().min(1),
      quantity: z.number().int().min(1).max(50),
      ownerCustomerId: z.string().min(1).optional(),
      cashSessionId: z.string().min(1),
      idempotencyKey: z.string().uuid(),
    })
    .strict(),
  getContext: buildActionContext,
  handler: async (input, ctx) =>
    sellPrepaidVouchers(prisma, {
      productId: input.productId,
      quantity: input.quantity,
      cashSessionId: input.cashSessionId,
      actorId: ctx.user.id,
      deviceId: ctx.deviceId,
      ip: ctx.ip,
      idempotencyKey: input.idempotencyKey,
      ...(input.ownerCustomerId
        ? { ownerCustomerId: input.ownerCustomerId }
        : {}),
    }),
});

export const activateReservedVoucherAction = createAction({
  name: "activateReservedVoucher",
  permission: Permission.VOUCHER_SELL,
  auditAction: "voucher.activate_reserved",
  schema: z
    .object({
      publicToken: z.string().min(6).max(500),
      cashSessionId: z.string().min(1),
      idempotencyKey: z.string().uuid(),
    })
    .strict(),
  getContext: buildActionContext,
  handler: async (input, ctx) =>
    activateReservedVoucherAtCash(prisma, {
      publicToken: input.publicToken,
      cashSessionId: input.cashSessionId,
      actorId: ctx.user.id,
      idempotencyKey: input.idempotencyKey,
    }),
});

export const lookupVoucherAction = createAction({
  name: "lookupVoucher",
  permission: Permission.VOUCHER_REDEEM,
  schema: z.object({ publicToken: z.string().min(6).max(500) }).strict(),
  getContext: buildActionContext,
  handler: async (input) => {
    const v = await resolveVoucherPublic(prisma, input.publicToken);
    if (!v) throw new Error("NOT_FOUND");
    return v;
  },
});

export const extendVoucherAction = createAction({
  name: "extendVoucher",
  permission: Permission.VOUCHER_EXTEND,
  auditAction: "voucher.extend",
  schema: z
    .object({
      voucherId: z.string().min(1),
      newExpiresAt: z.string().datetime(),
      reason: z.string().min(3).max(200),
    })
    .strict(),
  getContext: buildActionContext,
  handler: async (input, ctx) => {
    await extendVoucher(prisma, {
      voucherId: input.voucherId,
      newExpiresAt: new Date(input.newExpiresAt),
      reason: input.reason,
      actorId: ctx.user.id,
    });
    return { ok: true as const };
  },
});
