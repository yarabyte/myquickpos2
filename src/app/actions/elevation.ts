"use server";

import { z } from "zod";
import { createAction } from "@/lib/action";
import { prisma } from "@/lib/db";
import { Permission } from "@/lib/rbac";
import { buildActionContext } from "@/lib/session";
import { requestElevation } from "@/server/services/elevation";

const elevationActionSchema = z.enum([
  "order.voidLine",
  "discount.apply",
  "payment.refund",
  "order.comp",
  "cash.reopen",
]);

export const requestElevationAction = createAction({
  name: "requestElevation",
  schema: z
    .object({
      managerPin: z.string().regex(/^\d{4}$/),
      action: elevationActionSchema,
      entityId: z.string().min(1),
      amount: z.number().int().nonnegative().optional(),
    })
    .strict(),
  permission: Permission.DISCOUNT_APPLY,
  getContext: buildActionContext,
  handler: async (input, ctx) => {
    return requestElevation(prisma, {
      managerPin: input.managerPin,
      action: input.action,
      entityId: input.entityId,
      ...(input.amount !== undefined ? { amount: input.amount } : {}),
      actorId: ctx.user.id,
      deviceId: ctx.deviceId,
      ip: ctx.ip,
    });
  },
});
