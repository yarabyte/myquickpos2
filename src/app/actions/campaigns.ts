"use server";

import { z } from "zod";
import { createAction } from "@/lib/action";
import { prisma } from "@/lib/db";
import { Permission } from "@/lib/rbac";
import { buildActionContext } from "@/lib/session";
import { normalizePhone } from "@/lib/phone";
import {
  cancelCampaign,
  createCampaign,
  estimateAudience,
  getCampaign,
  launchCampaign,
  listCampaigns,
  pauseCampaign,
  resumeCampaign,
  scheduleCampaign,
  sendCampaignTest,
} from "@/server/services/campaigns";

const segmentSchema = z
  .object({
    tags: z.array(z.string().min(1).max(40)).max(20).optional(),
    inactiveDays: z.number().int().min(1).max(3650).optional(),
    birthdayMonth: z.number().int().min(1).max(12).optional(),
  })
  .strict();

function toSegmentFilter(raw: z.infer<typeof segmentSchema>): {
  tags?: string[];
  inactiveDays?: number;
  birthdayMonth?: number;
} {
  return {
    ...(raw.tags !== undefined ? { tags: raw.tags } : {}),
    ...(raw.inactiveDays !== undefined
      ? { inactiveDays: raw.inactiveDays }
      : {}),
    ...(raw.birthdayMonth !== undefined
      ? { birthdayMonth: raw.birthdayMonth }
      : {}),
  };
}

export const listCampaignsAction = createAction({
  name: "listCampaigns",
  permission: Permission.CAMPAIGN_SEND,
  schema: z.object({}).strict(),
  getContext: buildActionContext,
  handler: async () => listCampaigns(prisma),
});

export const getCampaignAction = createAction({
  name: "getCampaign",
  permission: Permission.CAMPAIGN_SEND,
  schema: z.object({ id: z.string().min(1) }).strict(),
  getContext: buildActionContext,
  handler: async (input) => getCampaign(prisma, input.id),
});

export const estimateAudienceAction = createAction({
  name: "estimateAudience",
  permission: Permission.CAMPAIGN_SEND,
  schema: z.object({ segment: segmentSchema }).strict(),
  getContext: buildActionContext,
  handler: async (input) =>
    estimateAudience(prisma, toSegmentFilter(input.segment)),
});

export const createCampaignAction = createAction({
  name: "createCampaign",
  permission: Permission.CAMPAIGN_SEND,
  auditAction: "campaign.created",
  schema: z
    .object({
      name: z.string().min(1).max(120),
      body: z.string().min(1).max(2000),
      imageUrl: z.string().url().max(500).optional(),
      segment: segmentSchema,
    })
    .strict(),
  getContext: buildActionContext,
  handler: async (input, ctx) =>
    createCampaign(prisma, {
      name: input.name,
      body: input.body,
      segment: toSegmentFilter(input.segment),
      createdById: ctx.user.id,
      ...(input.imageUrl !== undefined ? { imageUrl: input.imageUrl } : {}),
    }),
});

export const scheduleCampaignAction = createAction({
  name: "scheduleCampaign",
  permission: Permission.CAMPAIGN_SEND,
  auditAction: "campaign.scheduled",
  schema: z
    .object({
      id: z.string().min(1),
      scheduledFor: z.string().datetime(),
    })
    .strict(),
  getContext: buildActionContext,
  handler: async (input) =>
    scheduleCampaign(prisma, {
      id: input.id,
      scheduledFor: new Date(input.scheduledFor),
    }),
});

export const launchCampaignAction = createAction({
  name: "launchCampaign",
  permission: Permission.CAMPAIGN_SEND,
  auditAction: "campaign.launched",
  schema: z
    .object({
      id: z.string().min(1),
      confirmed: z.literal(true),
    })
    .strict(),
  getContext: buildActionContext,
  handler: async (input) =>
    launchCampaign(prisma, { id: input.id, confirmed: input.confirmed }),
});

export const pauseCampaignAction = createAction({
  name: "pauseCampaign",
  permission: Permission.CAMPAIGN_SEND,
  auditAction: "campaign.paused",
  schema: z.object({ id: z.string().min(1) }).strict(),
  getContext: buildActionContext,
  handler: async (input) => pauseCampaign(prisma, input.id),
});

export const resumeCampaignAction = createAction({
  name: "resumeCampaign",
  permission: Permission.CAMPAIGN_SEND,
  auditAction: "campaign.resumed",
  schema: z.object({ id: z.string().min(1) }).strict(),
  getContext: buildActionContext,
  handler: async (input) => resumeCampaign(prisma, input.id),
});

export const cancelCampaignAction = createAction({
  name: "cancelCampaign",
  permission: Permission.CAMPAIGN_SEND,
  auditAction: "campaign.cancelled",
  schema: z.object({ id: z.string().min(1) }).strict(),
  getContext: buildActionContext,
  handler: async (input) => cancelCampaign(prisma, input.id),
});

export const sendCampaignTestAction = createAction({
  name: "sendCampaignTest",
  permission: Permission.CAMPAIGN_SEND,
  auditAction: "campaign.test",
  schema: z
    .object({
      campaignId: z.string().min(1),
      phone: z.string().min(8).max(20),
    })
    .strict(),
  getContext: buildActionContext,
  handler: async (input) => {
    const phone = normalizePhone(input.phone);
    if (!phone) {
      throw new Error("INVALID_PHONE");
    }
    return sendCampaignTest(prisma, {
      campaignId: input.campaignId,
      phone,
    });
  },
});
