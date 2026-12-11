import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getEnv, resetEnvCache } from "@/lib/env";
import { WhatsAppPriority } from "@/server/domain/whatsapp-priority";
import { WasenderClient } from "@/server/services/wasender-client";
import { processNextOutboundMessage } from "@/server/services/whatsapp-queue";
import { handleWasenderWebhook } from "@/server/services/wasender-webhook";
import { getTestDatabase, type TestDatabase } from "../helpers/db";
import { validEnvFixture } from "../helpers/env";

const sentBodies: Array<{ to: string; text: string }> = [];

const server = setupServer(
  http.post(
    "https://www.wasenderapi.com/api/send-message",
    async ({ request }) => {
      const body = (await request.json()) as { to: string; text: string };
      sentBodies.push(body);
      if (body.text.includes("FORCE_429")) {
        return HttpResponse.json(
          { success: false, message: "rate" },
          { status: 429 },
        );
      }
      return HttpResponse.json({
        success: true,
        data: { msgId: 42_000 + sentBodies.length, status: "in_progress" },
      });
    },
  ),
);

describe("file WhatsApp + webhook", () => {
  let db: TestDatabase;

  beforeAll(async () => {
    for (const [k, v] of Object.entries(validEnvFixture())) {
      process.env[k] = v;
    }
    resetEnvCache();
    getEnv();
    server.listen();
    db = await getTestDatabase();
  }, 180_000);

  afterAll(async () => {
    server.close();
    await db?.stop();
  });

  beforeEach(async () => {
    sentBodies.length = 0;
    server.resetHandlers();
    await db.prisma.outboundMessage.deleteMany();
    await db.prisma.inboundEvent.deleteMany();
    await db.prisma.consent.deleteMany();
    await db.prisma.customer.deleteMany();
    await db.prisma.whatsAppQueueState.deleteMany();
    await db.prisma.whatsAppQueueState.create({
      data: {
        id: "default",
        ratePerMinute: 60,
        capacity: 60,
        tokens: 60,
        dailyCap: 5000,
      },
    });
  });

  it("respecte le débit sous rafale (token bucket)", async () => {
    await db.prisma.whatsAppQueueState.update({
      where: { id: "default" },
      data: { ratePerMinute: 3, capacity: 3, tokens: 3 },
    });

    for (let i = 0; i < 10; i += 1) {
      await db.prisma.outboundMessage.create({
        data: {
          to: `+2376900000${String(i).padStart(2, "0")}`,
          body: `msg ${i}`,
          priority: WhatsAppPriority.TRANSACTIONAL,
          status: "QUEUED",
        },
      });
    }

    const client = new WasenderClient(getEnv().WASENDER_API_KEY, fetch);
    let sent = 0;
    for (let i = 0; i < 10; i += 1) {
      const result = await processNextOutboundMessage(db.prisma, client);
      if (result.processed && result.success) sent += 1;
    }
    expect(sent).toBe(3);
    expect(sentBodies.length).toBe(3);
  });

  it("met la file en pause sur 429", async () => {
    await db.prisma.outboundMessage.create({
      data: {
        to: "+237690001111",
        body: "FORCE_429",
        priority: WhatsAppPriority.OTP,
        status: "QUEUED",
      },
    });
    const client = new WasenderClient(getEnv().WASENDER_API_KEY, fetch);
    await processNextOutboundMessage(db.prisma, client);
    const state = await db.prisma.whatsAppQueueState.findUniqueOrThrow({
      where: { id: "default" },
    });
    expect(state.paused).toBe(true);
    expect(state.pausedReason).toBe("RATE_LIMIT_429");
  });

  it("refuse un webhook sans signature valide", async () => {
    const result = await handleWasenderWebhook(db.prisma, {
      signature: "wrong",
      body: { event: "messages.upsert", data: {} },
    });
    expect(result).toEqual({ ok: false, status: 401 });
  });

  it("ignore un webhook rejoué (idempotence)", async () => {
    const secret = getEnv().WASENDER_WEBHOOK_SECRET;
    const body = {
      event: "messages.upsert",
      id: "evt-1",
      data: {
        key: { id: "m1", remoteJid: "237690001234@s.whatsapp.net" },
        message: { conversation: "bonjour" },
      },
    };
    const first = await handleWasenderWebhook(db.prisma, {
      signature: secret,
      body,
    });
    const second = await handleWasenderWebhook(db.prisma, {
      signature: secret,
      body,
    });
    expect(first).toEqual({ ok: true });
    expect(second).toEqual({ ok: true, duplicate: true });
    expect(await db.prisma.inboundEvent.count()).toBe(1);
  });

  it("annule un message marketing sans consentement au moment de l'envoi", async () => {
    await db.prisma.customer.create({
      data: {
        phone: "+237690009999",
        firstName: "No",
        lastName: "Marketing",
        customerNumber: "MQ-00999",
        marketingConsentAt: null,
      },
    });
    await db.prisma.outboundMessage.create({
      data: {
        to: "+237690009999",
        body: "Promo!",
        priority: WhatsAppPriority.CAMPAIGN,
        status: "QUEUED",
        requiresMarketingConsent: true,
      },
    });

    const client = new WasenderClient(getEnv().WASENDER_API_KEY, fetch);
    // Force campaign hours by using midday UTC (~13h Douala)
    const now = new Date("2026-03-09T12:00:00Z");
    await processNextOutboundMessage(db.prisma, client, now, () => 0);

    const msg = await db.prisma.outboundMessage.findFirstOrThrow();
    expect(msg.status).toBe("CANCELLED");
    expect(msg.error).toBe("NO_MARKETING_CONSENT");
    expect(sentBodies.length).toBe(0);
  });
});
