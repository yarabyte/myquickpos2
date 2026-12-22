"use server";

import { z } from "zod";
import { createAction } from "@/lib/action";
import { prisma } from "@/lib/db";
import { Permission } from "@/lib/rbac";
import { buildActionContext } from "@/lib/session";
import { consumeElevation } from "@/server/services/elevation";
import * as orders from "@/server/services/orders";

const elevationToken = z.string().min(1);

export const openOrderAction = createAction({
  name: "openOrder",
  schema: z
    .object({
      id: z.string().uuid(),
      tableId: z.string().min(1).optional(),
      outlet: z.enum(["SALLE", "BAR"]),
      covers: z.number().int().positive().max(99),
      waiterId: z.string().min(1).optional(),
      barAccountName: z.string().min(1).max(80).optional(),
      partyLabel: z.string().min(1).max(40).optional(),
    })
    .strict(),
  permission: Permission.ORDER_CREATE,
  auditAction: "order.opened",
  getContext: buildActionContext,
  handler: async (input, ctx) => {
    const waiterId = input.waiterId ?? ctx.user.id;
    return orders.openOrder(prisma, {
      id: input.id,
      outlet: input.outlet,
      covers: input.covers,
      waiterId,
      ...(input.tableId !== undefined ? { tableId: input.tableId } : {}),
      ...(input.barAccountName !== undefined
        ? { barAccountName: input.barAccountName }
        : {}),
      ...(input.partyLabel !== undefined
        ? { partyLabel: input.partyLabel }
        : {}),
    });
  },
});

export const addOrderLineAction = createAction({
  name: "addOrderLine",
  schema: z
    .object({
      orderId: z.string().min(1),
      productId: z.string().min(1),
      qty: z.number().int().positive(),
      optionIds: z.array(z.string().min(1)).optional(),
      comment: z.string().max(200).optional(),
      expectedVersion: z.number().int().positive(),
    })
    .strict(),
  permission: Permission.ORDER_CREATE,
  getContext: buildActionContext,
  handler: async (input) =>
    orders.addOrderLine(prisma, {
      orderId: input.orderId,
      productId: input.productId,
      qty: input.qty,
      expectedVersion: input.expectedVersion,
      ...(input.optionIds !== undefined ? { optionIds: input.optionIds } : {}),
      ...(input.comment !== undefined ? { comment: input.comment } : {}),
    }),
});

export const updateLineQtyAction = createAction({
  name: "updateLineQty",
  schema: z
    .object({
      orderId: z.string().min(1),
      lineId: z.string().min(1),
      qty: z.number().int().positive(),
      expectedVersion: z.number().int().positive(),
    })
    .strict(),
  permission: Permission.ORDER_CREATE,
  getContext: buildActionContext,
  handler: async (input) => orders.updateLineQty(prisma, input),
});

export const removeDraftLineAction = createAction({
  name: "removeDraftLine",
  schema: z
    .object({
      orderId: z.string().min(1),
      lineId: z.string().min(1),
      expectedVersion: z.number().int().positive(),
    })
    .strict(),
  permission: Permission.ORDER_CREATE,
  getContext: buildActionContext,
  handler: async (input) => orders.removeDraftLine(prisma, input),
});

export const discardEmptyPartyAction = createAction({
  name: "discardEmptyParty",
  schema: z
    .object({
      orderId: z.string().min(1),
      expectedVersion: z.number().int().positive(),
    })
    .strict(),
  permission: Permission.ORDER_CREATE,
  auditAction: "order.empty_discarded",
  getContext: buildActionContext,
  handler: async (input) => orders.discardEmptyParty(prisma, input),
});

export const sendOrderAction = createAction({
  name: "sendOrder",
  schema: z
    .object({
      orderId: z.string().min(1),
      expectedVersion: z.number().int().positive(),
    })
    .strict(),
  permission: Permission.ORDER_SEND,
  auditAction: "order.sent",
  getContext: buildActionContext,
  handler: async (input) => orders.sendOrder(prisma, input),
});

export const requestBillAction = createAction({
  name: "requestBill",
  schema: z.object({ orderId: z.string().min(1) }).strict(),
  permission: Permission.ORDER_SEND,
  auditAction: "order.bill_requested",
  getContext: buildActionContext,
  handler: async (input) => orders.requestBill(prisma, input),
});

export const transferOrderAction = createAction({
  name: "transferOrder",
  schema: z
    .object({
      orderId: z.string().min(1),
      toTableId: z.string().min(1),
    })
    .strict(),
  permission: Permission.ORDER_TRANSFER,
  auditAction: "order.transferred",
  getContext: buildActionContext,
  handler: async (input) => orders.transferOrder(prisma, input),
});

export const mergeOrdersAction = createAction({
  name: "mergeOrders",
  schema: z
    .object({
      sourceOrderId: z.string().min(1),
      targetOrderId: z.string().min(1),
    })
    .strict(),
  permission: Permission.ORDER_TRANSFER,
  auditAction: "order.merged",
  getContext: buildActionContext,
  handler: async (input) => orders.mergeOrders(prisma, input),
});

export const voidOrderLineAction = createAction({
  name: "voidOrderLine",
  schema: z
    .object({
      orderId: z.string().min(1),
      lineId: z.string().min(1),
      reason: z.string().min(1).max(300),
      elevationTokenId: elevationToken,
    })
    .strict(),
  permission: Permission.ORDER_VOID_LINE,
  getContext: buildActionContext,
  handler: async (input, _ctx) => {
    const elevation = await consumeElevation(prisma, {
      tokenId: input.elevationTokenId,
      action: "order.voidLine",
      entityId: input.lineId,
    });
    if (!elevation.ok) {
      throw new Error(elevation.reason);
    }
    return orders.voidOrderLine(prisma, {
      orderId: input.orderId,
      lineId: input.lineId,
      reason: input.reason,
      managerId: elevation.managerId,
    });
  },
});

export const getOrderWithDetailsAction = createAction({
  name: "getOrderWithDetails",
  schema: z.object({ orderId: z.string().min(1) }).strict(),
  permission: Permission.ORDER_CREATE,
  getContext: buildActionContext,
  handler: async (input) => orders.getOrderWithDetails(prisma, input),
});

export const listOpenOrdersAction = createAction({
  name: "listOpenOrders",
  schema: z.object({}).strict(),
  // Waiters need this to resume an open table order (salle).
  permission: Permission.ORDER_CREATE,
  getContext: buildActionContext,
  handler: async () => orders.listOpenOrders(prisma),
});
