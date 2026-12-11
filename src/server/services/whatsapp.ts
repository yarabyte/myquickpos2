import type { PrismaClient } from "@prisma/client";
import { logger } from "@/lib/logger";
import { maskPhone } from "@/lib/phone";
import { WhatsAppPriority } from "@/server/domain/whatsapp-priority";

export type WhatsAppMessage = {
  phone: string;
  body: string;
  priority?: number;
  templateKey?: string;
  variables?: Record<string, string>;
  requiresMarketingConsent?: boolean;
  /** Public image URL (Wasender CDN or hosted) — sent as image + caption. */
  imageUrl?: string;
};

export interface WhatsAppSender {
  enqueue(message: WhatsAppMessage): Promise<void>;
}

/**
 * Queues messages into OutboundMessage only — never calls Wasender directly.
 * The worker is the sole sender.
 */
export class QueuedWhatsAppSender implements WhatsAppSender {
  constructor(private readonly db: PrismaClient) {}

  async enqueue(message: WhatsAppMessage): Promise<void> {
    const priority = message.priority ?? WhatsAppPriority.TRANSACTIONAL;
    await this.db.outboundMessage.create({
      data: {
        to: message.phone,
        body: message.body,
        priority,
        status: "QUEUED",
        templateKey: message.templateKey ?? null,
        ...(message.variables ? { variables: message.variables } : {}),
        ...(message.imageUrl ? { imageUrl: message.imageUrl } : {}),
        requiresMarketingConsent: message.requiresMarketingConsent ?? false,
        nextAttemptAt: new Date(),
      },
    });

    const preview = message.body.replace(/\d{4,}/g, "****");
    logger.info(
      {
        phone: maskPhone(message.phone),
        preview,
        priority,
        hasImage: Boolean(message.imageUrl),
      },
      "whatsapp enqueued",
    );
  }
}

/** @deprecated Use QueuedWhatsAppSender — alias kept for gradual migration. */
export class StubWhatsAppSender extends QueuedWhatsAppSender {}
