"use server";

import { z } from "zod";
import { createAction } from "@/lib/action";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { can, Permission, requirePermission } from "@/lib/rbac";
import { buildActionContext } from "@/lib/session";
import { applyOrderDiscount } from "@/server/services/discounts";
import { consumeElevation } from "@/server/services/elevation";
import { collectPayment } from "@/server/services/payments";

const paymentSchema = z
  .object({
    method: z.enum([
      "CASH",
      "CARD",
      "ORANGE_MONEY",
      "MTN_MOMO",
      "VOUCHER",
      "LOYALTY",
      "COMPANY_ACCOUNT",
    ]),
    amount: z.number().int().nonnegative(),
    reference: z.string().min(1).max(120).optional(),
    idempotencyKey: z.string().min(8).max(128),
    voucherPublicToken: z.string().min(10).max(200).optional(),
  })
  .strict();

export const collectPaymentAction = createAction({
  name: "collectPayment",
  schema: z
    .object({
      orderId: z.string().min(1),
      cashSessionId: z.string().min(1),
      payments: z.array(paymentSchema).min(1).max(10),
    })
    .strict(),
  permission: Permission.PAYMENT_COLLECT,
  getContext: buildActionContext,
  handler: async (input, ctx) =>
    collectPayment(prisma, {
      orderId: input.orderId,
      cashSessionId: input.cashSessionId,
      payments: input.payments.map((p) => ({
        method: p.method,
        amount: p.amount,
        idempotencyKey: p.idempotencyKey,
        ...(p.reference !== undefined ? { reference: p.reference } : {}),
        ...(p.voucherPublicToken !== undefined
          ? { voucherPublicToken: p.voucherPublicToken }
          : {}),
      })),
      actorId: ctx.user.id,
      deviceId: ctx.deviceId,
      ip: ctx.ip,
    }),
});

const collectPaymentsSchema = z
  .object({
    orderId: z.string().min(1),
    cashSessionId: z.string().min(1),
    payments: z.array(paymentSchema).min(1).max(10),
  })
  .strict();

export async function collectPaymentsAction(
  raw: z.infer<typeof collectPaymentsSchema>,
): Promise<
  | {
      ok: true;
      ticketId: string;
      fiscalNumber: number;
      totalTtc: number;
      print?: Awaited<ReturnType<typeof collectPayment>>["print"];
    }
  | { ok: false; reason: string }
> {
  const parsed = collectPaymentsSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, reason: "BAD_REQUEST" };
  }
  const ctx = await buildActionContext();
  if (!ctx) {
    return { ok: false, reason: "UNAUTHORIZED" };
  }
  try {
    requirePermission(ctx.user, Permission.PAYMENT_COLLECT);
  } catch {
    return { ok: false, reason: "FORBIDDEN" };
  }
  try {
    const result = await collectPayment(prisma, {
      orderId: parsed.data.orderId,
      cashSessionId: parsed.data.cashSessionId,
      payments: parsed.data.payments.map((p) => ({
        method: p.method,
        amount: p.amount,
        idempotencyKey: p.idempotencyKey,
        ...(p.reference !== undefined ? { reference: p.reference } : {}),
        ...(p.voucherPublicToken !== undefined
          ? { voucherPublicToken: p.voucherPublicToken }
          : {}),
      })),
      actorId: ctx.user.id,
      deviceId: ctx.deviceId,
      ip: ctx.ip,
    });
    return {
      ok: true,
      ticketId: result.ticketId,
      fiscalNumber: result.fiscalNumber,
      totalTtc: result.totalTtc,
      ...(result.print ? { print: result.print } : {}),
    };
  } catch (error) {
    const reason = error instanceof Error ? error.message : "UNKNOWN";
    return { ok: false, reason };
  }
}

export const applyDiscountAction = createAction({
  name: "applyOrderDiscount",
  schema: z
    .object({
      orderId: z.string().min(1),
      type: z.enum(["PERCENT", "AMOUNT"]),
      value: z.number().int().nonnegative(),
      scope: z.enum(["LINE", "ORDER"]),
      orderLineId: z.string().min(1).optional(),
      elevationTokenId: z.string().min(1).optional(),
    })
    .strict(),
  permission: Permission.DISCOUNT_APPLY,
  getContext: buildActionContext,
  handler: async (input, ctx) => {
    let approvedBy: string | null = null;
    if (input.elevationTokenId) {
      const consumed = await consumeElevation(prisma, {
        tokenId: input.elevationTokenId,
        action: "discount.apply",
        entityId: input.orderId,
        amount: input.type === "AMOUNT" ? input.value : null,
      });
      if (!consumed.ok) {
        await audit({
          actorId: ctx.user.id,
          deviceId: ctx.deviceId,
          ip: ctx.ip,
          action: "discount.apply_denied",
          reason: consumed.reason,
        });
        throw new Error("FORBIDDEN");
      }
      approvedBy = consumed.managerId;
    } else if (can(ctx.user, Permission.DISCOUNT_APPROVE)) {
      approvedBy = ctx.user.id;
    }

    const discountInput: Parameters<typeof applyOrderDiscount>[1] = {
      orderId: input.orderId,
      scope: input.scope,
      type: input.type,
      value: input.value,
      actorId: ctx.user.id,
      approvedBy,
      deviceId: ctx.deviceId,
      ip: ctx.ip,
    };
    if (input.orderLineId !== undefined) {
      discountInput.orderLineId = input.orderLineId;
    }
    return applyOrderDiscount(prisma, discountInput);
  },
});
