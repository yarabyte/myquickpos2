"use server";

import { z } from "zod";
import { createAction } from "@/lib/action";
import { prisma } from "@/lib/db";
import { Permission } from "@/lib/rbac";
import { buildActionContext } from "@/lib/session";
import {
  adjustLoyalty,
  getActiveLoyaltyRule,
  getCustomerLoyaltyBalance,
  upsertLoyaltyRule,
} from "@/server/services/loyalty";

export const getLoyaltyRuleAction = createAction({
  name: "getLoyaltyRule",
  permission: Permission.LOYALTY_MANAGE,
  schema: z.object({}).strict(),
  getContext: buildActionContext,
  handler: async () => getActiveLoyaltyRule(prisma),
});

export const saveLoyaltyRuleAction = createAction({
  name: "saveLoyaltyRule",
  permission: Permission.LOYALTY_MANAGE,
  auditAction: "loyalty.rule_update",
  schema: z
    .object({
      x: z.number().int().min(1).max(100),
      y: z.number().int().min(1).max(20),
      eligibleProductIds: z.array(z.string().min(1)).min(1).max(50),
      rewardValidityDays: z.number().int().min(1).max(365),
      countMode: z.enum(["PER_COVER", "PER_VISIT"]),
      countVouchers: z.boolean(),
    })
    .strict(),
  getContext: buildActionContext,
  handler: async (input) => upsertLoyaltyRule(prisma, input),
});

export const getCustomerLoyaltyAction = createAction({
  name: "getCustomerLoyalty",
  permission: Permission.CUSTOMER_READ,
  schema: z.object({ customerId: z.string().min(1) }).strict(),
  getContext: buildActionContext,
  handler: async (input) => getCustomerLoyaltyBalance(prisma, input.customerId),
});

export const adjustLoyaltyAction = createAction({
  name: "adjustLoyalty",
  permission: Permission.LOYALTY_ADJUST,
  auditAction: "loyalty.adjustment",
  schema: z
    .object({
      customerId: z.string().min(1),
      delta: z
        .number()
        .int()
        .refine((n) => n !== 0),
      note: z.string().min(3).max(200),
    })
    .strict(),
  getContext: buildActionContext,
  handler: async (input, ctx) => {
    await adjustLoyalty(prisma, {
      customerId: input.customerId,
      delta: input.delta,
      note: input.note,
      actorId: ctx.user.id,
    });
    return { ok: true as const };
  },
});
