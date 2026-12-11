"use server";

import { z } from "zod";
import { createAction } from "@/lib/action";
import { prisma } from "@/lib/db";
import { Permission } from "@/lib/rbac";
import { buildActionContext } from "@/lib/session";
import { pauseQueue, resumeQueue } from "@/server/services/whatsapp-queue";
import {
  connectWasenderSession,
  createWasenderSession,
  deleteWasenderSession,
  disconnectWasenderSession,
  getWasenderSessionPublic,
  refreshWasenderQr,
  refreshWasenderStatus,
} from "@/server/services/wasender-session";

export const getWhatsAppDashboardAction = createAction({
  name: "getWhatsAppDashboard",
  permission: Permission.WHATSAPP_MANAGE,
  schema: z.object({}).strict(),
  getContext: buildActionContext,
  handler: async () => {
    const [state, queued, failed, sentToday, session] = await Promise.all([
      prisma.whatsAppQueueState.upsert({
        where: { id: "default" },
        create: { id: "default" },
        update: {},
      }),
      prisma.outboundMessage.count({ where: { status: "QUEUED" } }),
      prisma.outboundMessage.count({ where: { status: "FAILED" } }),
      prisma.outboundMessage.count({
        where: {
          status: { in: ["SENT", "DELIVERED", "READ"] },
          sentAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
        },
      }),
      getWasenderSessionPublic(prisma),
    ]);

    const recent = await prisma.outboundMessage.findMany({
      orderBy: { createdAt: "desc" },
      take: 30,
      select: {
        id: true,
        to: true,
        status: true,
        priority: true,
        error: true,
        attempts: true,
        createdAt: true,
        sentAt: true,
        templateKey: true,
      },
    });

    const sessionConnected =
      session.status === "connected" || state.sessionConnected;

    return {
      state: {
        paused: state.paused,
        pausedReason: state.pausedReason,
        ratePerMinute: state.ratePerMinute,
        dailyCap: state.dailyCap,
        sentToday: state.sentToday,
        tokens: state.tokens,
        sessionConnected,
        campaignStartHour: state.campaignStartHour,
        campaignEndHour: state.campaignEndHour,
      },
      session,
      counts: { queued, failed, sentToday },
      recent,
    };
  },
});

export const createWasenderSessionAction = createAction({
  name: "createWasenderSession",
  permission: Permission.WHATSAPP_MANAGE,
  schema: z
    .object({
      phone: z.string().min(8).max(20),
    })
    .strict(),
  getContext: buildActionContext,
  handler: async (input, ctx) => {
    const result = await createWasenderSession(prisma, {
      phone: input.phone,
      actorId: ctx.user.id,
      ip: ctx.ip,
      deviceId: ctx.deviceId,
    });
    if (!result.ok) {
      return { ok: false as const, reason: result.reason };
    }
    return { ok: true as const, session: result.session };
  },
});

export const connectWasenderSessionAction = createAction({
  name: "connectWasenderSession",
  permission: Permission.WHATSAPP_MANAGE,
  schema: z.object({}).strict(),
  getContext: buildActionContext,
  handler: async (_input, ctx) => {
    const result = await connectWasenderSession(prisma, {
      actorId: ctx.user.id,
      ip: ctx.ip,
      deviceId: ctx.deviceId,
    });
    if (!result.ok) {
      return { ok: false as const, reason: result.reason };
    }
    return { ok: true as const, session: result.session };
  },
});

export const refreshWasenderQrAction = createAction({
  name: "refreshWasenderQr",
  permission: Permission.WHATSAPP_MANAGE,
  schema: z.object({}).strict(),
  getContext: buildActionContext,
  handler: async () => {
    const result = await refreshWasenderQr(prisma);
    if (!result.ok) {
      return { ok: false as const, reason: result.reason };
    }
    return { ok: true as const, session: result.session };
  },
});

export const refreshWasenderStatusAction = createAction({
  name: "refreshWasenderStatus",
  permission: Permission.WHATSAPP_MANAGE,
  schema: z.object({}).strict(),
  getContext: buildActionContext,
  handler: async () => refreshWasenderStatus(prisma),
});

export const disconnectWasenderSessionAction = createAction({
  name: "disconnectWasenderSession",
  permission: Permission.WHATSAPP_MANAGE,
  schema: z.object({}).strict(),
  getContext: buildActionContext,
  handler: async (_input, ctx) => {
    const result = await disconnectWasenderSession(prisma, {
      actorId: ctx.user.id,
      ip: ctx.ip,
      deviceId: ctx.deviceId,
    });
    if (!result.ok) {
      return { ok: false as const, reason: result.reason };
    }
    return { ok: true as const };
  },
});

export const deleteWasenderSessionAction = createAction({
  name: "deleteWasenderSession",
  permission: Permission.WHATSAPP_MANAGE,
  schema: z.object({}).strict(),
  getContext: buildActionContext,
  handler: async (_input, ctx) => {
    const result = await deleteWasenderSession(prisma, {
      actorId: ctx.user.id,
      ip: ctx.ip,
      deviceId: ctx.deviceId,
    });
    if (!result.ok) {
      return { ok: false as const, reason: result.reason };
    }
    return {
      ok: true as const,
      session: await getWasenderSessionPublic(prisma),
    };
  },
});

export const pauseWhatsAppQueueAction = createAction({
  name: "pauseWhatsAppQueue",
  permission: Permission.WHATSAPP_MANAGE,
  auditAction: "whatsapp.queue_pause",
  schema: z.object({ reason: z.string().max(120).optional() }).strict(),
  getContext: buildActionContext,
  handler: async (input) => {
    await pauseQueue(prisma, input.reason ?? "MANUAL");
    return { ok: true as const };
  },
});

export const resumeWhatsAppQueueAction = createAction({
  name: "resumeWhatsAppQueue",
  permission: Permission.WHATSAPP_MANAGE,
  auditAction: "whatsapp.queue_resume",
  schema: z.object({}).strict(),
  getContext: buildActionContext,
  handler: async () => {
    await resumeQueue(prisma);
    await prisma.whatsAppQueueState.update({
      where: { id: "default" },
      data: { alertSentAt: null },
    });
    return { ok: true as const };
  },
});

export const updateWhatsAppRateAction = createAction({
  name: "updateWhatsAppRate",
  permission: Permission.WHATSAPP_MANAGE,
  auditAction: "whatsapp.rate_update",
  schema: z
    .object({
      ratePerMinute: z.number().int().min(1).max(60),
      dailyCap: z.number().int().min(1).max(50_000),
      campaignStartHour: z.number().int().min(0).max(23),
      campaignEndHour: z.number().int().min(1).max(24),
    })
    .strict(),
  getContext: buildActionContext,
  handler: async (input) => {
    await prisma.whatsAppQueueState.upsert({
      where: { id: "default" },
      create: {
        id: "default",
        ratePerMinute: input.ratePerMinute,
        capacity: input.ratePerMinute,
        tokens: input.ratePerMinute,
        dailyCap: input.dailyCap,
        campaignStartHour: input.campaignStartHour,
        campaignEndHour: input.campaignEndHour,
      },
      update: {
        ratePerMinute: input.ratePerMinute,
        capacity: input.ratePerMinute,
        dailyCap: input.dailyCap,
        campaignStartHour: input.campaignStartHour,
        campaignEndHour: input.campaignEndHour,
      },
    });
    return { ok: true as const };
  },
});
