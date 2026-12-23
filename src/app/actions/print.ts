"use server";

import { z } from "zod";
import { createAction } from "@/lib/action";
import { prisma } from "@/lib/db";
import { Permission } from "@/lib/rbac";
import { buildActionContext } from "@/lib/session";
import {
  ackPrintJob,
  failPrintJob,
  printAddition,
  reprintTicket,
} from "@/server/services/print-jobs";

export const printAdditionAction = createAction({
  name: "printAddition",
  schema: z.object({ orderId: z.string().min(1) }).strict(),
  permission: Permission.PAYMENT_COLLECT,
  getContext: buildActionContext,
  handler: async (input, ctx) =>
    printAddition(prisma, {
      orderId: input.orderId,
      actorId: ctx.user.id,
      deviceId: ctx.deviceId,
      ip: ctx.ip,
    }),
});

export const reprintTicketAction = createAction({
  name: "reprintTicket",
  schema: z.object({ ticketId: z.string().min(1) }).strict(),
  permission: Permission.TICKET_REPRINT,
  getContext: buildActionContext,
  handler: async (input, ctx) =>
    reprintTicket(prisma, {
      ticketId: input.ticketId,
      actorId: ctx.user.id,
      deviceId: ctx.deviceId,
      ip: ctx.ip,
    }),
});

export const ackPrintJobAction = createAction({
  name: "ackPrintJob",
  schema: z.object({ printJobId: z.string().min(1) }).strict(),
  permission: Permission.PAYMENT_COLLECT,
  getContext: buildActionContext,
  handler: async (input) => {
    const result = await ackPrintJob(prisma, { printJobId: input.printJobId });
    if (!result.ok) {
      throw new Error(result.reason);
    }
    return { ok: true as const };
  },
});

export const failPrintJobAction = createAction({
  name: "failPrintJob",
  schema: z.object({ printJobId: z.string().min(1) }).strict(),
  permission: Permission.PAYMENT_COLLECT,
  getContext: buildActionContext,
  handler: async (input) => {
    const result = await failPrintJob(prisma, { printJobId: input.printJobId });
    if (!result.ok) {
      throw new Error(result.reason);
    }
    return { ok: true as const };
  },
});

/** Bootstrap: WS URL for local print-agent (token lives in IndexedDB). */
export const getPrintAgentBootstrapAction = createAction({
  name: "getPrintAgentBootstrap",
  schema: z.object({}).strict(),
  permission: Permission.PAYMENT_COLLECT,
  getContext: buildActionContext,
  handler: async () => ({
    wsUrl: "ws://127.0.0.1:9123",
  }),
});
