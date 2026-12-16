"use server";

import { z } from "zod";
import { createAction } from "@/lib/action";
import { prisma } from "@/lib/db";
import { DEVICE_KINDS } from "@/lib/device-kind";
import { Permission } from "@/lib/rbac";
import { buildActionContext, getRequestIp } from "@/lib/session";
import { revalidatePath } from "next/cache";
import {
  completeDevicePairing,
  createDevicePairing,
  deleteDevice,
  issueLanHubTokens,
  issuePrintAgentToken,
  renameDevice,
} from "@/server/services/devices";
import { setDeviceCookie } from "@/app/actions/auth";

export const createPairingAction = createAction({
  name: "createDevicePairing",
  schema: z
    .object({
      name: z.string().min(1).max(80),
      kind: z.enum(DEVICE_KINDS),
    })
    .strict(),
  permission: Permission.DEVICE_MANAGE,
  getContext: buildActionContext,
  handler: async (input, ctx) => {
    return createDevicePairing(prisma, {
      name: input.name,
      kind: input.kind,
      actorId: ctx.user.id,
      ip: ctx.ip,
    });
  },
});

export async function pairDeviceAction(raw: unknown) {
  const parsed = z
    .object({ code: z.string().min(10) })
    .strict()
    .safeParse(raw);
  if (!parsed.success) {
    return { ok: false as const, reason: "INVALID" as const };
  }
  const result = await completeDevicePairing(prisma, {
    code: parsed.data.code,
    ip: await getRequestIp(),
  });
  if (!result.ok) return result;
  await setDeviceCookie(result.deviceToken);
  return {
    ok: true as const,
    deviceId: result.deviceId,
    /** Persist in IndexedDB for print-agent WS auth; also set PRINT_AGENT_TOKEN. */
    deviceToken: result.deviceToken,
  };
}

export const issuePrintAgentTokenAction = createAction({
  name: "issuePrintAgentToken",
  schema: z.object({ deviceId: z.string().min(1) }).strict(),
  permission: Permission.DEVICE_MANAGE,
  getContext: buildActionContext,
  handler: async (input, ctx) => {
    const result = await issuePrintAgentToken(prisma, {
      deviceId: input.deviceId,
      actorId: ctx.user.id,
      ip: ctx.ip,
    });
    if (!result.ok) {
      throw new Error(result.reason);
    }
    return { printToken: result.printToken };
  },
});

export const issueLanHubTokensAction = createAction({
  name: "issueLanHubTokens",
  schema: z.object({ deviceId: z.string().min(1) }).strict(),
  permission: Permission.DEVICE_MANAGE,
  getContext: buildActionContext,
  handler: async (input, ctx) => {
    const result = await issueLanHubTokens(prisma, {
      deviceId: input.deviceId,
      actorId: ctx.user.id,
      ip: ctx.ip,
    });
    if (!result.ok) {
      throw new Error(result.reason);
    }
    return {
      cashierToken: result.cashierToken,
      tabletToken: result.tabletToken,
    };
  },
});

export const renameDeviceAction = createAction({
  name: "renameDevice",
  schema: z
    .object({
      deviceId: z.string().min(1),
      name: z.string().trim().min(1).max(80),
    })
    .strict(),
  permission: Permission.DEVICE_MANAGE,
  getContext: buildActionContext,
  handler: async (input, ctx) => {
    const result = await renameDevice(prisma, {
      deviceId: input.deviceId,
      name: input.name,
      actorId: ctx.user.id,
      ip: ctx.ip,
    });
    if (!result.ok) {
      throw new Error(result.reason);
    }
    return { id: result.id, name: result.name };
  },
});

export const assignDeviceUsersAction = createAction({
  name: "assignDeviceUsers",
  schema: z
    .object({
      deviceId: z.string().min(1),
      userIds: z.array(z.string().min(1)).max(50),
    })
    .strict(),
  permission: Permission.DEVICE_MANAGE,
  auditAction: "device.users_assigned",
  getContext: buildActionContext,
  handler: async (input, ctx) => {
    const { assignUsersToDevice } = await import("@/server/services/devices");
    return assignUsersToDevice(prisma, {
      deviceId: input.deviceId,
      userIds: input.userIds,
      actorId: ctx.user.id,
      ip: ctx.ip,
    });
  },
});

export const deleteDeviceAction = createAction({
  name: "deleteDevice",
  schema: z.object({ deviceId: z.string().min(1) }).strict(),
  permission: Permission.DEVICE_MANAGE,
  getContext: buildActionContext,
  handler: async (input, ctx) => {
    const result = await deleteDevice(prisma, {
      deviceId: input.deviceId,
      actorId: ctx.user.id,
      ip: ctx.ip,
    });
    if (!result.ok) {
      throw new Error(result.reason);
    }
    revalidatePath("/admin/devices");
    return { ok: true as const };
  },
});
