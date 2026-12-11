import type { Prisma, PrismaClient } from "@prisma/client";
import {
  campaignWindowHours,
  estimateCampaignDuration,
} from "@/server/domain/campaign-estimate";
import type { SegmentFilter } from "@/server/domain/campaign-segment";
import { WhatsAppPriority } from "@/server/domain/whatsapp-priority";
import { renderTemplate } from "@/server/domain/template-render";

function parseSegment(raw: unknown): SegmentFilter {
  if (!raw || typeof raw !== "object") {
    return {};
  }
  const o = raw as Record<string, unknown>;
  const filter: SegmentFilter = {};
  if (Array.isArray(o.tags) && o.tags.every((t) => typeof t === "string")) {
    filter.tags = o.tags as string[];
  }
  if (typeof o.inactiveDays === "number") {
    filter.inactiveDays = o.inactiveDays;
  }
  if (typeof o.birthdayMonth === "number") {
    filter.birthdayMonth = o.birthdayMonth;
  }
  return filter;
}

/**
 * Resolve audience server-side — always requires latest MARKETING consent granted.
 */
export async function resolveCampaignAudience(
  db: PrismaClient,
  segment: SegmentFilter,
  now: Date = new Date(),
): Promise<Array<{ id: string; phone: string; firstName: string | null }>> {
  const customers = await db.customer.findMany({
    where: {
      anonymizedAt: null,
      deletedAt: null,
      phone: { not: "" },
      ...(segment.tags && segment.tags.length > 0
        ? { tags: { hasEvery: [...segment.tags] } }
        : {}),
      ...(segment.birthdayMonth !== undefined
        ? { birthMonth: segment.birthdayMonth }
        : {}),
    },
    select: {
      id: true,
      phone: true,
      firstName: true,
      tags: true,
      birthMonth: true,
      birthDay: true,
      consents: {
        where: { type: "MARKETING" },
        orderBy: { at: "desc" },
        take: 1,
      },
      // last ticket via orders — approximate with customer updatedAt if no orders
    },
  });

  const ids = customers.map((c) => c.id);
  const lastActivity =
    ids.length === 0
      ? []
      : await db.$queryRaw<Array<{ customerId: string; lastAt: Date }>>`
          SELECT o."customerId" AS "customerId", MAX(t."createdAt") AS "lastAt"
          FROM "Order" o
          INNER JOIN "Ticket" t ON t."orderId" = o.id
          WHERE o."customerId" = ANY(${ids}::text[])
          GROUP BY o."customerId"
        `;
  const lastMap = new Map(lastActivity.map((r) => [r.customerId, r.lastAt]));

  const result: Array<{
    id: string;
    phone: string;
    firstName: string | null;
  }> = [];

  for (const c of customers) {
    const consent = c.consents[0];
    if (!consent?.granted) {
      continue;
    }
    if (segment.inactiveDays !== undefined) {
      const last = lastMap.get(c.id) ?? null;
      const cutoff = now.getTime() - segment.inactiveDays * 86_400_000;
      if (last && last.getTime() > cutoff) {
        continue;
      }
    }
    result.push({
      id: c.id,
      phone: c.phone,
      firstName: c.firstName,
    });
  }
  return result;
}

export async function estimateAudience(
  db: PrismaClient,
  segment: SegmentFilter,
) {
  const audience = await resolveCampaignAudience(db, segment);
  const queue = await db.whatsAppQueueState.findUnique({
    where: { id: "default" },
  });
  const rate = queue?.ratePerMinute ?? 20;
  const dailyCap = queue?.dailyCap ?? 2000;
  const start = queue?.campaignStartHour ?? 8;
  const end = queue?.campaignEndHour ?? 20;
  const estimate = estimateCampaignDuration({
    recipientCount: audience.length,
    ratePerMinute: rate,
    dailyCap,
    windowHoursPerDay: campaignWindowHours(start, end),
  });
  return {
    recipientCount: audience.length,
    estimate,
    ratePerMinute: rate,
    dailyCap,
  };
}

export async function createCampaign(
  db: PrismaClient,
  input: {
    name: string;
    body: string;
    imageUrl?: string;
    segment: SegmentFilter;
    createdById: string;
  },
) {
  const audience = await resolveCampaignAudience(db, input.segment);
  return db.campaign.create({
    data: {
      name: input.name.trim(),
      body: input.body,
      imageUrl: input.imageUrl ?? null,
      segment: input.segment as Prisma.InputJsonValue,
      recipientCount: audience.length,
      status: "DRAFT",
      createdById: input.createdById,
    },
  });
}

export async function listCampaigns(db: PrismaClient) {
  return db.campaign.findMany({
    orderBy: { createdAt: "desc" },
    take: 50,
  });
}

export async function getCampaign(db: PrismaClient, id: string) {
  const campaign = await db.campaign.findUnique({ where: { id } });
  if (!campaign) {
    throw new Error("NOT_FOUND");
  }
  const stats = await db.outboundMessage.groupBy({
    by: ["status"],
    where: { campaignId: id },
    _count: true,
  });
  const counts: Record<string, number> = {};
  for (const s of stats) {
    counts[s.status] = s._count;
  }
  return { ...campaign, messageStats: counts };
}

export async function scheduleCampaign(
  db: PrismaClient,
  input: { id: string; scheduledFor: Date },
) {
  const campaign = await db.campaign.findUnique({ where: { id: input.id } });
  if (!campaign) {
    throw new Error("NOT_FOUND");
  }
  if (campaign.status !== "DRAFT" && campaign.status !== "SCHEDULED") {
    throw new Error("INVALID_STATUS");
  }
  return db.campaign.update({
    where: { id: input.id },
    data: { status: "SCHEDULED", scheduledFor: input.scheduledFor },
  });
}

/**
 * Enqueue all recipients. Requires explicit confirmation at action layer.
 */
export async function launchCampaign(
  db: PrismaClient,
  input: { id: string; confirmed: boolean },
) {
  if (!input.confirmed) {
    throw new Error("CONFIRMATION_REQUIRED");
  }
  const campaign = await db.campaign.findUnique({ where: { id: input.id } });
  if (!campaign) {
    throw new Error("NOT_FOUND");
  }
  if (
    campaign.status !== "DRAFT" &&
    campaign.status !== "SCHEDULED" &&
    campaign.status !== "PAUSED"
  ) {
    throw new Error("INVALID_STATUS");
  }

  const segment = parseSegment(campaign.segment);
  const audience = await resolveCampaignAudience(db, segment);

  await db.$transaction(async (tx) => {
    await tx.campaign.update({
      where: { id: campaign.id },
      data: {
        status: "RUNNING",
        startedAt: campaign.startedAt ?? new Date(),
        recipientCount: audience.length,
      },
    });

    // Cancel leftover queued from previous pause restart? Keep delivered; only add missing phones
    const existing = await tx.outboundMessage.findMany({
      where: { campaignId: campaign.id },
      select: { to: true },
    });
    const already = new Set(existing.map((e) => e.to));

    const rows = audience
      .filter((a) => !already.has(a.phone))
      .map((a) => {
        const body = renderTemplate(campaign.body, {
          prenom: a.firstName?.trim() || "Client",
        });
        return {
          to: a.phone,
          body,
          priority: WhatsAppPriority.CAMPAIGN,
          status: "QUEUED" as const,
          templateKey: "campaign.custom",
          requiresMarketingConsent: true,
          campaignId: campaign.id,
          nextAttemptAt: new Date(),
        };
      });

    if (rows.length > 0) {
      // chunk inserts
      const chunk = 200;
      for (let i = 0; i < rows.length; i += chunk) {
        await tx.outboundMessage.createMany({
          data: rows.slice(i, i + chunk),
        });
      }
    }
  });

  return getCampaign(db, campaign.id);
}

export async function pauseCampaign(db: PrismaClient, id: string) {
  const campaign = await db.campaign.findUnique({ where: { id } });
  if (!campaign || campaign.status !== "RUNNING") {
    throw new Error("INVALID_STATUS");
  }
  await db.$transaction(async (tx) => {
    await tx.campaign.update({
      where: { id },
      data: { status: "PAUSED" },
    });
    await tx.outboundMessage.updateMany({
      where: { campaignId: id, status: "QUEUED" },
      data: { status: "CANCELLED", error: "CAMPAIGN_PAUSED" },
    });
  });
  return getCampaign(db, id);
}

export async function resumeCampaign(db: PrismaClient, id: string) {
  return launchCampaign(db, { id, confirmed: true });
}

export async function cancelCampaign(db: PrismaClient, id: string) {
  const campaign = await db.campaign.findUnique({ where: { id } });
  if (!campaign) {
    throw new Error("NOT_FOUND");
  }
  if (campaign.status === "COMPLETED" || campaign.status === "CANCELLED") {
    throw new Error("INVALID_STATUS");
  }
  await db.$transaction(async (tx) => {
    await tx.campaign.update({
      where: { id },
      data: { status: "CANCELLED", completedAt: new Date() },
    });
    await tx.outboundMessage.updateMany({
      where: { campaignId: id, status: { in: ["QUEUED", "SENDING"] } },
      data: { status: "CANCELLED", error: "CAMPAIGN_CANCELLED" },
    });
  });
  return getCampaign(db, id);
}

export async function sendCampaignTest(
  db: PrismaClient,
  input: { campaignId: string; phone: string },
) {
  const campaign = await db.campaign.findUnique({
    where: { id: input.campaignId },
  });
  if (!campaign) {
    throw new Error("NOT_FOUND");
  }
  const body = renderTemplate(campaign.body, { prenom: "Test" });
  await db.outboundMessage.create({
    data: {
      to: input.phone,
      body: `[TEST] ${body}`,
      priority: WhatsAppPriority.TRANSACTIONAL,
      status: "QUEUED",
      templateKey: "campaign.test",
      requiresMarketingConsent: false,
      nextAttemptAt: new Date(),
    },
  });
  return { ok: true as const };
}

/** Mark campaigns complete when no queued/sending left. */
export async function finalizeCompletedCampaigns(
  db: PrismaClient,
): Promise<number> {
  const running = await db.campaign.findMany({
    where: { status: "RUNNING" },
    select: { id: true },
  });
  let n = 0;
  for (const c of running) {
    const pending = await db.outboundMessage.count({
      where: {
        campaignId: c.id,
        status: { in: ["QUEUED", "SENDING"] },
      },
    });
    if (pending === 0) {
      await db.campaign.update({
        where: { id: c.id },
        data: { status: "COMPLETED", completedAt: new Date() },
      });
      n += 1;
    }
  }
  return n;
}
