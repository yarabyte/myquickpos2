import type { DiscountScope, DiscountType, PrismaClient } from "@prisma/client";
import { audit } from "@/lib/audit";
import { applyDiscount } from "@/server/domain/discount";
import { computeOrderTotals } from "@/server/domain/order-totals";
import { posEvents } from "@/server/services/pos-events";

const WAITER_MAX_PERCENT = 10;
const WAITER_MAX_AMOUNT_XAF = 5_000;

function computeDiscountAmountApplied(input: {
  scope: DiscountScope;
  type: DiscountType;
  value: number;
  orderLineId: string | null;
  lines: Array<{
    id: string;
    qty: number;
    unitPrice: number;
    vatRateBp: number;
    status: string;
  }>;
  existingDiscounts: Array<{
    scope: DiscountScope;
    orderLineId: string | null;
    type: DiscountType;
    value: number;
  }>;
}): number {
  if (input.scope === "LINE") {
    if (!input.orderLineId) {
      throw new Error("LINE_ID_REQUIRED");
    }
    const line = input.lines.find((l) => l.id === input.orderLineId);
    if (!line || line.status === "VOIDED") {
      throw new Error("LINE_NOT_FOUND");
    }
    const gross = line.qty * line.unitPrice;
    return applyDiscount({
      baseTtc: gross,
      type: input.type,
      value: input.value,
    }).discountAmount;
  }

  const subtotal = computeOrderTotals({
    lines: input.lines.map((l) => ({
      id: l.id,
      qty: l.qty,
      unitPriceTtc: l.unitPrice,
      vatRateBp: l.vatRateBp,
      voided: l.status === "VOIDED",
    })),
    discounts: input.existingDiscounts.map((d) => ({
      scope: d.scope,
      ...(d.orderLineId ? { lineId: d.orderLineId } : {}),
      type: d.type,
      value: d.value,
    })),
  }).totalTtc;

  return applyDiscount({
    baseTtc: subtotal,
    type: input.type,
    value: input.value,
  }).discountAmount;
}

function needsManagerApproval(type: DiscountType, value: number): boolean {
  if (type === "PERCENT") {
    return value > WAITER_MAX_PERCENT;
  }
  return value > WAITER_MAX_AMOUNT_XAF;
}

export async function applyOrderDiscount(
  db: PrismaClient,
  input: {
    orderId: string;
    scope: DiscountScope;
    type: DiscountType;
    value: number;
    orderLineId?: string;
    actorId: string;
    approvedBy?: string | null;
    deviceId?: string | null;
    ip?: string | null;
  },
) {
  const order = await db.order.findUnique({
    where: { id: input.orderId },
    include: { lines: true, discounts: true },
  });
  if (!order) {
    throw new Error("NOT_FOUND");
  }
  if (order.status === "PAID" || order.status === "VOID") {
    throw new Error("INVALID_TRANSITION");
  }

  const requiresApproval = needsManagerApproval(input.type, input.value);
  if (requiresApproval && !input.approvedBy) {
    throw new Error("ELEVATION_REQUIRED");
  }

  const amountApplied = computeDiscountAmountApplied({
    scope: input.scope,
    type: input.type,
    value: input.value,
    orderLineId: input.orderLineId ?? null,
    lines: order.lines,
    existingDiscounts: order.discounts,
  });

  const discount = await db.$transaction(async (tx) => {
    const created = await tx.discount.create({
      data: {
        orderId: input.orderId,
        scope: input.scope,
        type: input.type,
        value: input.value,
        amountApplied,
        approvedBy: input.approvedBy ?? null,
        ...(input.orderLineId ? { orderLineId: input.orderLineId } : {}),
      },
    });
    await tx.order.update({
      where: { id: input.orderId },
      data: { version: { increment: 1 } },
    });
    return created;
  });

  await audit({
    actorId: input.actorId,
    validatorId: input.approvedBy ?? null,
    deviceId: input.deviceId ?? null,
    ip: input.ip ?? null,
    action: "discount.applied",
    entityType: "Discount",
    entityId: discount.id,
    after: {
      orderId: input.orderId,
      scope: input.scope,
      type: input.type,
      value: input.value,
      amountApplied,
    },
  });

  posEvents.publish({
    type: "order.updated",
    payload: { orderId: input.orderId, status: order.status },
  });

  return discount;
}
