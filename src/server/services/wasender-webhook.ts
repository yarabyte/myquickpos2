import { z } from "zod";
import type { PrismaClient } from "@prisma/client";
import { logger } from "@/lib/logger";
import { normalizePhone } from "@/lib/phone";
import { isStopMessage } from "@/server/domain/stop-parser";
import { getWasenderCredentials } from "@/server/services/wasender-credentials";
import {
  revokeMarketingConsentByPhone,
  updateOutboundStatusByProviderId,
} from "@/server/services/whatsapp-queue";
import { verifyWasenderWebhookSignature } from "@/server/services/wasender-client";

const webhookSchema = z
  .object({
    event: z.string().min(1).max(120),
    data: z.unknown().optional(),
    id: z.string().max(200).optional(),
    timestamp: z.union([z.number(), z.string().max(64)]).optional(),
  })
  .strict();

function extractProviderEventId(
  payload: z.infer<typeof webhookSchema>,
): string {
  if (payload.id) {
    return payload.id;
  }
  const data = payload.data;
  if (data && typeof data === "object") {
    const record = data as Record<string, unknown>;
    const key = record.key;
    if (key && typeof key === "object") {
      const id = (key as { id?: unknown }).id;
      if (typeof id === "string" || typeof id === "number") {
        return `${payload.event}:${id}`;
      }
    }
    if (typeof record.msgId === "string" || typeof record.msgId === "number") {
      return `${payload.event}:${record.msgId}`;
    }
  }
  // Deterministic fallback from event + serialized data (idempotence best-effort).
  return `${payload.event}:${JSON.stringify(payload.data ?? {})}`.slice(0, 200);
}

function extractInboundText(data: unknown): {
  phone: string | null;
  text: string;
} {
  if (!data || typeof data !== "object") {
    return { phone: null, text: "" };
  }
  const record = data as Record<string, unknown>;
  const message = record.message;
  let text = "";
  if (message && typeof message === "object") {
    const m = message as Record<string, unknown>;
    if (typeof m.conversation === "string") {
      text = m.conversation;
    } else if (
      m.extendedTextMessage &&
      typeof m.extendedTextMessage === "object" &&
      typeof (m.extendedTextMessage as { text?: unknown }).text === "string"
    ) {
      text = (m.extendedTextMessage as { text: string }).text;
    }
  }
  if (!text && typeof record.body === "string") {
    text = record.body;
  }

  let phoneRaw: string | null = null;
  const key = record.key;
  if (key && typeof key === "object") {
    const remote = (key as { remoteJid?: unknown }).remoteJid;
    if (typeof remote === "string") {
      phoneRaw = remote.replace(/@.*$/, "");
      if (!phoneRaw.startsWith("+")) {
        phoneRaw = `+${phoneRaw}`;
      }
    }
  }
  if (!phoneRaw && typeof record.from === "string") {
    phoneRaw = record.from;
  }

  return { phone: phoneRaw ? normalizePhone(phoneRaw) : null, text };
}

function extractStatusUpdate(
  data: unknown,
): { providerId: string; status: "DELIVERED" | "READ" | "FAILED" } | null {
  if (!data || typeof data !== "object") {
    return null;
  }
  const record = data as Record<string, unknown>;
  const msgId = record.msgId ?? record.id;
  if (typeof msgId !== "string" && typeof msgId !== "number") {
    return null;
  }
  const statusRaw = String(record.status ?? record.ack ?? "").toLowerCase();
  let status: "DELIVERED" | "READ" | "FAILED" | null = null;
  if (statusRaw.includes("read") || statusRaw === "4") {
    status = "READ";
  } else if (
    statusRaw.includes("deliver") ||
    statusRaw === "3" ||
    statusRaw === "2"
  ) {
    status = "DELIVERED";
  } else if (statusRaw.includes("fail") || statusRaw.includes("error")) {
    status = "FAILED";
  }
  if (!status) {
    return null;
  }
  return { providerId: String(msgId), status };
}

export type WebhookHandleResult =
  { ok: true; duplicate?: boolean } | { ok: false; status: 400 | 401 };

export async function handleWasenderWebhook(
  db: PrismaClient,
  input: {
    signature: string | null;
    body: unknown;
  },
): Promise<WebhookHandleResult> {
  const creds = await getWasenderCredentials(db);
  if (
    !creds ||
    !verifyWasenderWebhookSignature(input.signature, creds.webhookSecret)
  ) {
    return { ok: false, status: 401 };
  }

  const parsed = webhookSchema.safeParse(input.body);
  if (!parsed.success) {
    return { ok: false, status: 400 };
  }

  const providerEventId = extractProviderEventId(parsed.data);
  const existing = await db.inboundEvent.findUnique({
    where: { providerEventId },
  });
  if (existing) {
    return { ok: true, duplicate: true };
  }

  // Store a whitelist only (no unexpected top-level fields).
  const storedPayload = {
    event: parsed.data.event,
    ...(parsed.data.id !== undefined ? { id: parsed.data.id } : {}),
    ...(parsed.data.timestamp !== undefined
      ? { timestamp: parsed.data.timestamp }
      : {}),
    ...(parsed.data.data !== undefined ? { data: parsed.data.data } : {}),
  };

  await db.inboundEvent.create({
    data: {
      providerEventId,
      type: parsed.data.event,
      payload: storedPayload,
      processedAt: new Date(),
    },
  });

  const event = parsed.data.event.toLowerCase();

  if (
    event.includes("messages.upsert") ||
    event.includes("message.received") ||
    event === "messages"
  ) {
    const { phone, text } = extractInboundText(parsed.data.data);
    if (phone && isStopMessage(text)) {
      await revokeMarketingConsentByPhone(db, phone);
      logger.info({ event }, "marketing consent revoked via STOP");
    }
  }

  if (event.includes("status") || event.includes("receipt")) {
    const update = extractStatusUpdate(parsed.data.data);
    if (update) {
      await updateOutboundStatusByProviderId(
        db,
        update.providerId,
        update.status,
      );
    }
  }

  if (event.includes("session")) {
    const payloadJson = JSON.stringify(parsed.data.data ?? {});
    if (/connect|open|ready|connected/i.test(payloadJson)) {
      await db.whatsAppQueueState.upsert({
        where: { id: "default" },
        create: {
          id: "default",
          sessionConnected: true,
          paused: false,
          pausedReason: null,
        },
        update: {
          alertSentAt: null,
          sessionConnected: true,
          paused: false,
          pausedReason: null,
          pausedAt: null,
        },
      });
      await db.wasenderSession.updateMany({
        where: { id: "default" },
        data: { status: "connected" },
      });
    } else if (/disconnect|logged.?out|close/i.test(payloadJson)) {
      await db.whatsAppQueueState.upsert({
        where: { id: "default" },
        create: { id: "default", sessionConnected: false },
        update: { sessionConnected: false },
      });
      await db.wasenderSession.updateMany({
        where: { id: "default" },
        data: { status: "disconnected" },
      });
    }
  }

  return { ok: true };
}
