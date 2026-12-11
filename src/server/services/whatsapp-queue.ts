import type { OutboundMessage, PrismaClient } from "@prisma/client";
import { getEnv } from "@/lib/env";
import { logger } from "@/lib/logger";
import { maskPhone } from "@/lib/phone";
import {
  type TokenBucketState,
  isWithinCampaignHours,
  tryConsume,
} from "@/server/domain/token-bucket";
import { nextAttemptAt, shouldGiveUp } from "@/server/domain/whatsapp-backoff";
import { WhatsAppPriority } from "@/server/domain/whatsapp-priority";
import { WasenderClient } from "@/server/services/wasender-client";

const CONSENT_VERSION = "1.0";

function toBucketState(row: {
  tokens: number;
  capacity: number;
  ratePerMinute: number;
  lastRefillAt: Date;
  sentToday: number;
  dailyCap: number;
  dayKey: string;
  paused: boolean;
}): TokenBucketState {
  return {
    tokens: row.tokens,
    capacity: row.capacity,
    ratePerMinute: row.ratePerMinute,
    lastRefillAt: row.lastRefillAt.getTime(),
    sentToday: row.sentToday,
    dailyCap: row.dailyCap,
    dayKey: row.dayKey,
    paused: row.paused,
  };
}

async function ensureQueueState(db: PrismaClient) {
  return db.whatsAppQueueState.upsert({
    where: { id: "default" },
    create: { id: "default" },
    update: {},
  });
}

export async function pauseQueue(
  db: PrismaClient,
  reason: string,
): Promise<void> {
  await db.whatsAppQueueState.upsert({
    where: { id: "default" },
    create: {
      id: "default",
      paused: true,
      pausedReason: reason,
      pausedAt: new Date(),
    },
    update: {
      paused: true,
      pausedReason: reason,
      pausedAt: new Date(),
    },
  });
  logger.warn({ reason }, "whatsapp queue paused");
}

export async function resumeQueue(db: PrismaClient): Promise<void> {
  await db.whatsAppQueueState.update({
    where: { id: "default" },
    data: {
      paused: false,
      pausedReason: null,
      pausedAt: null,
      sessionConnected: true,
    },
  });
}

async function hasMarketingConsent(
  db: PrismaClient,
  phone: string,
): Promise<boolean> {
  const customer = await db.customer.findFirst({
    where: { phone, anonymizedAt: null, deletedAt: null },
    select: { id: true, marketingConsentAt: true },
  });
  if (!customer) {
    return false;
  }
  const latest = await db.consent.findFirst({
    where: { customerId: customer.id, type: "MARKETING" },
    orderBy: { at: "desc" },
  });
  if (latest) {
    return latest.granted;
  }
  return Boolean(customer.marketingConsentAt);
}

export async function revokeMarketingConsentByPhone(
  db: PrismaClient,
  phone: string,
): Promise<boolean> {
  const customer = await db.customer.findFirst({
    where: { phone, anonymizedAt: null },
  });
  if (!customer) {
    return false;
  }
  await db.$transaction([
    db.consent.create({
      data: {
        customerId: customer.id,
        type: "MARKETING",
        granted: false,
        version: CONSENT_VERSION,
        source: "STOP",
      },
    }),
    db.customer.update({
      where: { id: customer.id },
      data: { marketingConsentAt: null },
    }),
    db.outboundMessage.updateMany({
      where: {
        to: phone,
        requiresMarketingConsent: true,
        status: { in: ["QUEUED", "SENDING"] },
      },
      data: { status: "CANCELLED", error: "CONSENT_REVOKED" },
    }),
  ]);
  return true;
}

async function claimNextMessage(
  db: PrismaClient,
  now: Date,
): Promise<OutboundMessage | null> {
  const candidates = await db.outboundMessage.findMany({
    where: {
      status: "QUEUED",
      nextAttemptAt: { lte: now },
    },
    orderBy: [{ priority: "desc" }, { createdAt: "asc" }],
    take: 20,
  });

  for (const msg of candidates) {
    if (msg.priority <= WhatsAppPriority.CAMPAIGN) {
      const state = await ensureQueueState(db);
      if (
        !isWithinCampaignHours(
          now,
          state.campaignStartHour,
          state.campaignEndHour,
        )
      ) {
        continue;
      }
    }

    if (msg.requiresMarketingConsent) {
      const allowed = await hasMarketingConsent(db, msg.to);
      if (!allowed) {
        await db.outboundMessage.update({
          where: { id: msg.id },
          data: { status: "CANCELLED", error: "NO_MARKETING_CONSENT" },
        });
        continue;
      }
    }

    const claimed = await db.outboundMessage.updateMany({
      where: { id: msg.id, status: "QUEUED" },
      data: { status: "SENDING", attempts: { increment: 1 } },
    });
    if (claimed.count === 1) {
      return db.outboundMessage.findUniqueOrThrow({ where: { id: msg.id } });
    }
  }
  return null;
}

export type ProcessOnceResult =
  | { processed: false; reason: string; waitMs: number }
  | { processed: true; messageId: string; waitMs: number; success: boolean };

/**
 * Process at most one outbound message. Sole path to WasenderClient.sendMessage.
 */
export async function processNextOutboundMessage(
  db: PrismaClient,
  client: WasenderClient = new WasenderClient(),
  now: Date = new Date(),
  random: () => number = Math.random,
): Promise<ProcessOnceResult> {
  const stateRow = await ensureQueueState(db);
  const decision = tryConsume(toBucketState(stateRow), now, random);

  await db.whatsAppQueueState.update({
    where: { id: "default" },
    data: {
      tokens: decision.state.tokens,
      lastRefillAt: new Date(decision.state.lastRefillAt),
      sentToday: decision.state.sentToday,
      dayKey: decision.state.dayKey,
      capacity: decision.state.capacity,
      ratePerMinute: decision.state.ratePerMinute,
      dailyCap: decision.state.dailyCap,
      paused: decision.state.paused,
    },
  });

  if (!decision.ok) {
    return {
      processed: false,
      reason: decision.reason,
      waitMs: decision.waitMs,
    };
  }

  const msg = await claimNextMessage(db, now);
  if (!msg) {
    // Refund the token since nothing was sent.
    await db.whatsAppQueueState.update({
      where: { id: "default" },
      data: {
        tokens: { increment: 1 },
        sentToday: { decrement: 1 },
      },
    });
    return { processed: false, reason: "EMPTY_QUEUE", waitMs: decision.waitMs };
  }

  // Re-check marketing consent at send time.
  if (msg.requiresMarketingConsent) {
    const allowed = await hasMarketingConsent(db, msg.to);
    if (!allowed) {
      await db.outboundMessage.update({
        where: { id: msg.id },
        data: { status: "CANCELLED", error: "NO_MARKETING_CONSENT" },
      });
      return {
        processed: true,
        messageId: msg.id,
        waitMs: decision.waitMs,
        success: false,
      };
    }
  }

  const result = await client.sendMessage({
    to: msg.to,
    text: msg.body,
    ...(msg.imageUrl ? { imageUrl: msg.imageUrl } : {}),
  });

  if (result.ok) {
    await db.outboundMessage.update({
      where: { id: msg.id },
      data: {
        status: "SENT",
        providerId: result.providerId,
        sentAt: now,
        error: null,
      },
    });
    logger.info({ id: msg.id, to: maskPhone(msg.to) }, "whatsapp sent");
    return {
      processed: true,
      messageId: msg.id,
      waitMs: decision.waitMs,
      success: true,
    };
  }

  if (result.status === 429 || result.sessionDisconnected) {
    await pauseQueue(
      db,
      result.status === 429 ? "RATE_LIMIT_429" : "SESSION_DISCONNECTED",
    );
    await db.outboundMessage.update({
      where: { id: msg.id },
      data: {
        status: "QUEUED",
        error: result.message,
        nextAttemptAt: nextAttemptAt(msg.attempts, now),
      },
    });
    await maybeAlertAdmin(db, result.message);
    return {
      processed: true,
      messageId: msg.id,
      waitMs: 60_000,
      success: false,
    };
  }

  if (!result.retryable || shouldGiveUp(msg.attempts)) {
    await db.outboundMessage.update({
      where: { id: msg.id },
      data: { status: "FAILED", error: result.message },
    });
  } else {
    await db.outboundMessage.update({
      where: { id: msg.id },
      data: {
        status: "QUEUED",
        error: result.message,
        nextAttemptAt: nextAttemptAt(msg.attempts, now),
      },
    });
  }

  return {
    processed: true,
    messageId: msg.id,
    waitMs: decision.waitMs,
    success: false,
  };
}

async function maybeAlertAdmin(
  db: PrismaClient,
  reason: string,
): Promise<void> {
  const state = await ensureQueueState(db);
  if (state.alertSentAt) {
    return;
  }
  const admin = await db.user.findFirst({
    where: { role: "ADMIN", isActive: true, deletedAt: null },
    orderBy: { createdAt: "asc" },
  });
  if (!admin) {
    return;
  }
  await db.outboundMessage.create({
    data: {
      to: admin.phone,
      body: `MyQuickPOS : file WhatsApp en pause (${reason}). Vérifiez la session Wasender.`,
      priority: WhatsAppPriority.TRANSACTIONAL,
      status: "QUEUED",
      templateKey: "queue.alert",
    },
  });
  await db.whatsAppQueueState.update({
    where: { id: "default" },
    data: { alertSentAt: new Date() },
  });
}

export async function updateOutboundStatusByProviderId(
  db: PrismaClient,
  providerId: string,
  status: "DELIVERED" | "READ" | "FAILED",
  error?: string,
): Promise<void> {
  await db.outboundMessage.updateMany({
    where: { providerId },
    data: {
      status,
      ...(error ? { error } : {}),
    },
  });
}

/** Expose env for worker boot without unused-import lint. */
export function wasenderConfigured(): boolean {
  try {
    getEnv();
    return true;
  } catch {
    return false;
  }
}
