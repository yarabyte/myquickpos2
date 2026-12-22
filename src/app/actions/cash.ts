"use server";

import { z } from "zod";
import { createAction } from "@/lib/action";
import { prisma } from "@/lib/db";
import { Permission } from "@/lib/rbac";
import { buildActionContext } from "@/lib/session";
import {
  buildReportX,
  buildReportZ,
  closeSession,
  getOpenSessionTotals,
  openSession,
} from "@/server/services/cash-session";
import { createReportZPrintJob } from "@/server/services/print-jobs";
import {
  getOrderWithDetails,
  listOpenOrders,
  mapOrderToTotals,
  type LineOptionSnapshot,
} from "@/server/services/orders";
import type {
  ActionFail,
  ActionOk,
  CashSessionView,
  PosOrder,
} from "@/types/pos-ui";

function toPosOrder(
  order: NonNullable<Awaited<ReturnType<typeof getOrderWithDetails>>>,
): PosOrder {
  const totals = mapOrderToTotals(order);
  return {
    id: order.id,
    tableId: order.tableId,
    ...(order.table ? { tableNumber: order.table.number } : {}),
    status: order.status,
    version: order.version,
    covers: order.covers,
    outlet: order.outlet,
    ...(order.customerId ? { customerId: order.customerId } : {}),
    ...(order.customer
      ? {
          customer: {
            id: order.customer.id,
            customerNumber: order.customer.customerNumber,
            firstName: order.customer.firstName,
            lastName: order.customer.lastName,
          },
        }
      : {}),
    ...(order.companyId ? { companyId: order.companyId } : {}),
    ...(order.company?.legalName
      ? { companyName: order.company.legalName }
      : {}),
    totalTtc: totals.totalTtc,
    lines: order.lines.map((line) => {
      const options = Array.isArray(line.options)
        ? (line.options as LineOptionSnapshot[]).map((o) => o.name)
        : undefined;
      return {
        id: line.id,
        productId: line.productId,
        qty: line.qty,
        name: line.product.name,
        unitPrice: line.unitPrice,
        lineTotal: line.qty * line.unitPrice,
        comment: line.comment,
        status: line.status,
        ...(options && options.length > 0 ? { options } : {}),
      };
    }),
  };
}

export const openCashSessionAction = createAction({
  name: "openCashSession",
  schema: z
    .object({
      openingFloat: z.number().int().nonnegative(),
    })
    .strict(),
  permission: Permission.CASH_OPEN,
  auditAction: "cash.session_opened",
  getContext: buildActionContext,
  handler: async (
    input,
    ctx,
  ): Promise<ActionOk<{ session: CashSessionView }> | ActionFail> => {
    try {
      const session = await openSession(prisma, {
        openedBy: ctx.user.id,
        openingFloat: input.openingFloat,
      });
      return {
        ok: true,
        session: {
          id: session.id,
          openingFloat: session.openingFloat,
          openedAt: session.openedAt.toISOString(),
          totalCollected: 0,
          cashBalance: session.openingFloat,
        },
      };
    } catch (error) {
      const reason = error instanceof Error ? error.message : "UNKNOWN";
      return { ok: false, reason };
    }
  },
});

export const closeCashSessionAction = createAction({
  name: "closeCashSession",
  schema: z
    .object({
      countedCash: z.number().int().nonnegative(),
      sessionId: z.string().min(1),
    })
    .strict(),
  permission: Permission.CASH_CLOSE,
  getContext: buildActionContext,
  handler: async (
    input,
    ctx,
  ): Promise<
    | ActionOk<{
        closed: true;
        print?: Awaited<ReturnType<typeof createReportZPrintJob>>;
        printFailed?: boolean;
      }>
    | ActionFail
  > => {
    try {
      const closed = await closeSession(prisma, {
        sessionId: input.sessionId,
        closedBy: ctx.user.id,
        countedCash: input.countedCash,
        deviceId: ctx.deviceId,
        ip: ctx.ip,
      });
      // Print is best-effort: session is already committed.
      try {
        const print = await createReportZPrintJob(prisma, {
          sessionId: closed.id,
          openedAt: closed.openedAt,
          closedAt: closed.closedAt,
          openingFloat: closed.openingFloat,
          ticketCount: closed.reportZ.ticketCount,
          totalHt: closed.reportZ.totalHt,
          totalVat: closed.reportZ.totalVat,
          totalTtc: closed.reportZ.totalTtc,
          discountTotal: closed.reportZ.discountTotal,
          voidLineCount: closed.reportZ.voidLineCount,
          byMethod: closed.reportZ.byMethod as Record<string, number>,
          expectedCash: closed.reportZ.expectedCash,
          countedCash: closed.countedCash,
          variance: closed.variance,
          openedBy: closed.reportZ.openedBy,
          closedBy: closed.reportZ.closedBy,
        });
        return {
          ok: true,
          closed: true,
          print,
        };
      } catch {
        return { ok: true, closed: true, printFailed: true };
      }
    } catch (error) {
      const reason = error instanceof Error ? error.message : "UNKNOWN";
      return { ok: false, reason };
    }
  },
});

export const refreshCashSessionAction = createAction({
  name: "refreshCashSession",
  schema: z.object({ sessionId: z.string().min(1) }).strict(),
  permission: Permission.PAYMENT_COLLECT,
  getContext: buildActionContext,
  handler: async (
    input,
  ): Promise<ActionOk<{ session: CashSessionView }> | ActionFail> => {
    try {
      const session = await prisma.cashSession.findFirst({
        where: { id: input.sessionId, closedAt: null },
      });
      if (!session) {
        return { ok: false, reason: "NOT_FOUND" };
      }
      const totals = await getOpenSessionTotals(prisma, session.id);
      return {
        ok: true,
        session: {
          id: session.id,
          openingFloat: session.openingFloat,
          openedAt: session.openedAt.toISOString(),
          totalCollected: totals.totalCollected,
          cashBalance: totals.cashBalance,
        },
      };
    } catch (error) {
      const reason = error instanceof Error ? error.message : "UNKNOWN";
      return { ok: false, reason };
    }
  },
});

export const buildReportXAction = createAction({
  name: "buildReportX",
  schema: z.object({ sessionId: z.string().min(1) }).strict(),
  permission: Permission.REPORT_X,
  getContext: buildActionContext,
  handler: async (input) => buildReportX(prisma, input.sessionId),
});

export const buildReportZAction = createAction({
  name: "buildReportZ",
  schema: z.object({ sessionId: z.string().min(1) }).strict(),
  permission: Permission.REPORT_Z,
  getContext: buildActionContext,
  handler: async (input) => buildReportZ(prisma, input.sessionId),
});

export const getCaisseOrderAction = createAction({
  name: "getCaisseOrder",
  schema: z.object({ orderId: z.string().min(1) }).strict(),
  permission: Permission.PAYMENT_COLLECT,
  getContext: buildActionContext,
  handler: async (
    input,
  ): Promise<ActionOk<{ order: PosOrder }> | ActionFail> => {
    try {
      const order = await getOrderWithDetails(prisma, {
        orderId: input.orderId,
      });
      return { ok: true, order: toPosOrder(order) };
    } catch {
      return { ok: false, reason: "NOT_FOUND" };
    }
  },
});

export const listCaisseOrdersAction = createAction({
  name: "listCaisseOrders",
  schema: z.object({}).strict(),
  permission: Permission.PAYMENT_COLLECT,
  getContext: buildActionContext,
  handler: async () => listOpenOrders(prisma),
});
