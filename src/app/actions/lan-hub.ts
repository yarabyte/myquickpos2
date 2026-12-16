"use server";

import { z } from "zod";
import { createAction } from "@/lib/action";
import { prisma } from "@/lib/db";
import { Permission } from "@/lib/rbac";
import { buildActionContext } from "@/lib/session";
import { loadLanSnapshot } from "@/server/services/lan-snapshot";

export const relayContextAction = createAction({
  name: "relayContext",
  schema: z.object({}).strict(),
  permission: Permission.ORDER_CREATE,
  getContext: buildActionContext,
  handler: async (_input, ctx) => ({
    userId: ctx.user.id,
    deviceId: ctx.deviceId,
  }),
});

/** PIN hashes leave the server only toward the cashier browser, then localhost. */
export const lanSnapshotAction = createAction({
  name: "lanSnapshot",
  schema: z.object({}).strict(),
  permission: Permission.PAYMENT_COLLECT,
  getContext: buildActionContext,
  handler: async (_input, ctx) => {
    if (!ctx.deviceId) {
      return { ok: false as const, reason: "FORBIDDEN" as const };
    }
    const device = await prisma.device.findFirst({
      where: { id: ctx.deviceId, isActive: true },
      select: { kind: true },
    });
    if (!device || device.kind !== "POS") {
      return { ok: false as const, reason: "FORBIDDEN" as const };
    }
    const snapshot = await loadLanSnapshot(prisma);
    return { ok: true as const, snapshot };
  },
});
