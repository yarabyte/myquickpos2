import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { getEnv } from "@/lib/env";
import { logger } from "@/lib/logger";
import { maskPhone } from "@/lib/phone";

export const WASENDER_BASE = "https://www.wasenderapi.com/api";
const DEFAULT_TIMEOUT_MS = 15_000;

const sendSuccessSchema = z
  .object({
    success: z.literal(true),
    data: z
      .object({
        msgId: z.union([z.number(), z.string()]),
        jid: z.string().optional(),
        status: z.string().optional(),
      })
      .passthrough(),
  })
  .passthrough();

const uploadSuccessSchema = z
  .object({
    success: z.literal(true),
    publicUrl: z.string().url(),
  })
  .passthrough();

const sendErrorSchema = z
  .object({
    success: z.literal(false).optional(),
    message: z.string().optional(),
    error: z.string().optional(),
  })
  .passthrough();

const createSessionDataSchema = z
  .object({
    id: z.number().int(),
    name: z.string(),
    phone_number: z.string(),
    status: z.string().optional(),
    api_key: z.string().min(1),
    webhook_secret: z.string().min(1),
  })
  .passthrough();

const createSessionSuccessSchema = z
  .object({
    success: z.literal(true),
    data: createSessionDataSchema,
  })
  .passthrough();

const connectSessionDataSchema = z
  .object({
    status: z.string(),
    qrCode: z.string().optional(),
  })
  .passthrough();

const connectSessionSuccessSchema = z
  .object({
    success: z.literal(true),
    data: connectSessionDataSchema,
  })
  .passthrough();

const qrCodeSuccessSchema = z
  .object({
    success: z.literal(true),
    data: z
      .object({
        qrCode: z.string().min(1),
      })
      .passthrough(),
  })
  .passthrough();

const sessionStatusSuccessSchema = z
  .object({
    success: z.literal(true),
    data: z
      .object({
        status: z.string(),
      })
      .passthrough(),
  })
  .passthrough();

export type WasenderSendResult =
  | { ok: true; providerId: string }
  | {
      ok: false;
      status: number;
      retryable: boolean;
      sessionDisconnected: boolean;
      message: string;
    };

export type WasenderApiError = {
  ok: false;
  status: number;
  message: string;
};

export type CreateSessionResult =
  | {
      ok: true;
      id: number;
      name: string;
      phone: string;
      status: string;
      apiKey: string;
      webhookSecret: string;
    }
  | WasenderApiError;

export type ConnectSessionResult =
  { ok: true; status: string; qrCode: string | null } | WasenderApiError;

export type QrCodeResult = { ok: true; qrCode: string } | WasenderApiError;

export type SessionStatusResult =
  { ok: true; status: string } | WasenderApiError;

export type SimpleSessionResult = { ok: true } | WasenderApiError;

async function readJson(response: Response): Promise<unknown> {
  return response.json().catch(() => ({}));
}

function errorMessage(raw: unknown, fallback: string): string {
  const parsed = sendErrorSchema.safeParse(raw);
  if (!parsed.success) return fallback;
  return (parsed.data.message ?? parsed.data.error ?? fallback).slice(0, 200);
}

export class WasenderClient {
  constructor(
    private readonly apiKey: string = getEnv().WASENDER_API_KEY,
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly timeoutMs = DEFAULT_TIMEOUT_MS,
    private readonly personalAccessToken: string = getEnv()
      .WASENDER_PERSONAL_ACCESS_TOKEN,
  ) {}

  private async request(
    path: string,
    init: {
      method: string;
      token: string;
      body?: unknown;
    },
  ): Promise<{ status: number; raw: unknown }> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await this.fetchImpl(`${WASENDER_BASE}${path}`, {
        method: init.method,
        headers: {
          Authorization: `Bearer ${init.token}`,
          "Content-Type": "application/json",
        },
        ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
        signal: controller.signal,
      });
      return { status: response.status, raw: await readJson(response) };
    } finally {
      clearTimeout(timer);
    }
  }

  async sendText(to: string, text: string): Promise<WasenderSendResult> {
    return this.sendMessage({ to, text });
  }

  /**
   * Send text and optional image (Wasender `/send-message` + `imageUrl`).
   */
  async sendMessage(input: {
    to: string;
    text: string;
    imageUrl?: string;
  }): Promise<WasenderSendResult> {
    if (!this.apiKey) {
      return {
        ok: false,
        status: 0,
        retryable: false,
        sessionDisconnected: false,
        message: "NO_API_KEY",
      };
    }
    try {
      const { status, raw } = await this.request("/send-message", {
        method: "POST",
        token: this.apiKey,
        body: {
          to: input.to,
          text: input.text,
          ...(input.imageUrl ? { imageUrl: input.imageUrl } : {}),
        },
      });

      if (status === 429) {
        return {
          ok: false,
          status: 429,
          retryable: true,
          sessionDisconnected: false,
          message: "RATE_LIMITED",
        };
      }

      if (status === 401 || status === 403) {
        logger.warn(
          { status, to: maskPhone(input.to) },
          "wasender auth failure",
        );
        return {
          ok: false,
          status,
          retryable: false,
          sessionDisconnected: false,
          message: "UNAUTHORIZED",
        };
      }

      if (status < 200 || status >= 300) {
        const msg = errorMessage(raw, "SEND_FAILED");
        const sessionDisconnected =
          /session|disconnect|logged.?out/i.test(msg) || status === 409;
        return {
          ok: false,
          status,
          retryable: status >= 500 || sessionDisconnected,
          sessionDisconnected,
          message: msg,
        };
      }

      const parsed = sendSuccessSchema.safeParse(raw);
      if (!parsed.success) {
        return {
          ok: false,
          status,
          retryable: true,
          sessionDisconnected: false,
          message: "INVALID_RESPONSE",
        };
      }

      return { ok: true, providerId: String(parsed.data.data.msgId) };
    } catch (error) {
      const aborted = error instanceof Error && error.name === "AbortError";
      logger.warn(
        { to: maskPhone(input.to), aborted },
        "wasender request failed",
      );
      return {
        ok: false,
        status: 0,
        retryable: true,
        sessionDisconnected: false,
        message: aborted ? "TIMEOUT" : "NETWORK_ERROR",
      };
    }
  }

  /**
   * Upload media (base64 / data URL) → temporary public URL (24 h on Wasender).
   */
  async uploadMediaBase64(
    dataUrlOrBase64: string,
  ): Promise<{ ok: true; publicUrl: string } | WasenderApiError> {
    if (!this.apiKey) {
      return { ok: false, status: 0, message: "NO_API_KEY" };
    }
    try {
      const { status, raw } = await this.request("/upload", {
        method: "POST",
        token: this.apiKey,
        body: { base64: dataUrlOrBase64 },
      });
      if (status < 200 || status >= 300) {
        return {
          ok: false,
          status,
          message: errorMessage(raw, "UPLOAD_FAILED"),
        };
      }
      const parsed = uploadSuccessSchema.safeParse(raw);
      if (!parsed.success) {
        return { ok: false, status, message: "INVALID_RESPONSE" };
      }
      return { ok: true, publicUrl: parsed.data.publicUrl };
    } catch (error) {
      const aborted = error instanceof Error && error.name === "AbortError";
      return {
        ok: false,
        status: 0,
        message: aborted ? "TIMEOUT" : "NETWORK_ERROR",
      };
    }
  }

  async createSession(input: {
    name: string;
    phoneNumber: string;
    webhookUrl: string;
  }): Promise<CreateSessionResult> {
    try {
      const { status, raw } = await this.request("/whatsapp-sessions", {
        method: "POST",
        token: this.personalAccessToken,
        body: {
          name: input.name,
          phone_number: input.phoneNumber,
          account_protection: true,
          log_messages: false,
          read_incoming_messages: false,
          webhook_url: input.webhookUrl,
          webhook_enabled: true,
          webhook_events: [
            "messages.received",
            "messages.update",
            "session.status",
          ],
          ignore_groups: true,
          ignore_channels: true,
          ignore_broadcasts: true,
        },
      });

      if (status < 200 || status >= 300) {
        return {
          ok: false,
          status,
          message: errorMessage(raw, "CREATE_SESSION_FAILED"),
        };
      }

      const parsed = createSessionSuccessSchema.safeParse(raw);
      if (!parsed.success) {
        return { ok: false, status, message: "INVALID_RESPONSE" };
      }

      const data = parsed.data.data;
      return {
        ok: true,
        id: data.id,
        name: data.name,
        phone: data.phone_number,
        status: data.status ?? "NEED_SCAN",
        apiKey: data.api_key,
        webhookSecret: data.webhook_secret,
      };
    } catch (error) {
      const aborted = error instanceof Error && error.name === "AbortError";
      return {
        ok: false,
        status: 0,
        message: aborted ? "TIMEOUT" : "NETWORK_ERROR",
      };
    }
  }

  async connectSession(sessionId: number): Promise<ConnectSessionResult> {
    try {
      const { status, raw } = await this.request(
        `/whatsapp-sessions/${sessionId}/connect`,
        {
          method: "POST",
          token: this.personalAccessToken,
          body: { linkMethod: "qr" },
        },
      );
      if (status < 200 || status >= 300) {
        return {
          ok: false,
          status,
          message: errorMessage(raw, "CONNECT_FAILED"),
        };
      }
      const parsed = connectSessionSuccessSchema.safeParse(raw);
      if (!parsed.success) {
        return { ok: false, status, message: "INVALID_RESPONSE" };
      }
      return {
        ok: true,
        status: parsed.data.data.status,
        qrCode: parsed.data.data.qrCode ?? null,
      };
    } catch (error) {
      const aborted = error instanceof Error && error.name === "AbortError";
      return {
        ok: false,
        status: 0,
        message: aborted ? "TIMEOUT" : "NETWORK_ERROR",
      };
    }
  }

  async getQrCode(sessionId: number): Promise<QrCodeResult> {
    try {
      const { status, raw } = await this.request(
        `/whatsapp-sessions/${sessionId}/qrcode`,
        {
          method: "GET",
          token: this.personalAccessToken,
        },
      );
      if (status < 200 || status >= 300) {
        return {
          ok: false,
          status,
          message: errorMessage(raw, "QR_FAILED"),
        };
      }
      const parsed = qrCodeSuccessSchema.safeParse(raw);
      if (!parsed.success) {
        return { ok: false, status, message: "INVALID_RESPONSE" };
      }
      return { ok: true, qrCode: parsed.data.data.qrCode };
    } catch (error) {
      const aborted = error instanceof Error && error.name === "AbortError";
      return {
        ok: false,
        status: 0,
        message: aborted ? "TIMEOUT" : "NETWORK_ERROR",
      };
    }
  }

  async getSessionStatus(sessionId: number): Promise<SessionStatusResult> {
    try {
      const { status, raw } = await this.request(
        `/whatsapp-sessions/${sessionId}/status`,
        {
          method: "GET",
          token: this.personalAccessToken,
        },
      );
      if (status < 200 || status >= 300) {
        // Fallback: some plans expose status on the session detail endpoint.
        const detail = await this.request(`/whatsapp-sessions/${sessionId}`, {
          method: "GET",
          token: this.personalAccessToken,
        });
        if (detail.status < 200 || detail.status >= 300) {
          return {
            ok: false,
            status: detail.status,
            message: errorMessage(detail.raw, "STATUS_FAILED"),
          };
        }
        const detailParsed = z
          .object({
            success: z.literal(true).optional(),
            data: z.object({ status: z.string() }).passthrough(),
          })
          .passthrough()
          .safeParse(detail.raw);
        if (!detailParsed.success) {
          return {
            ok: false,
            status: detail.status,
            message: "INVALID_RESPONSE",
          };
        }
        return { ok: true, status: detailParsed.data.data.status };
      }
      const parsed = sessionStatusSuccessSchema.safeParse(raw);
      if (!parsed.success) {
        return { ok: false, status, message: "INVALID_RESPONSE" };
      }
      return { ok: true, status: parsed.data.data.status };
    } catch (error) {
      const aborted = error instanceof Error && error.name === "AbortError";
      return {
        ok: false,
        status: 0,
        message: aborted ? "TIMEOUT" : "NETWORK_ERROR",
      };
    }
  }

  async disconnectSession(sessionId: number): Promise<SimpleSessionResult> {
    try {
      const { status, raw } = await this.request(
        `/whatsapp-sessions/${sessionId}/disconnect`,
        {
          method: "POST",
          token: this.personalAccessToken,
          body: {},
        },
      );
      if (status < 200 || status >= 300) {
        return {
          ok: false,
          status,
          message: errorMessage(raw, "DISCONNECT_FAILED"),
        };
      }
      return { ok: true };
    } catch (error) {
      const aborted = error instanceof Error && error.name === "AbortError";
      return {
        ok: false,
        status: 0,
        message: aborted ? "TIMEOUT" : "NETWORK_ERROR",
      };
    }
  }

  async deleteSession(sessionId: number): Promise<SimpleSessionResult> {
    try {
      const { status, raw } = await this.request(
        `/whatsapp-sessions/${sessionId}`,
        {
          method: "DELETE",
          token: this.personalAccessToken,
        },
      );
      if (status < 200 || status >= 300) {
        return {
          ok: false,
          status,
          message: errorMessage(raw, "DELETE_FAILED"),
        };
      }
      return { ok: true };
    } catch (error) {
      const aborted = error instanceof Error && error.name === "AbortError";
      return {
        ok: false,
        status: 0,
        message: aborted ? "TIMEOUT" : "NETWORK_ERROR",
      };
    }
  }
}

export function verifyWasenderWebhookSignature(
  signatureHeader: string | null,
  secret: string,
): boolean {
  if (!signatureHeader || !secret) {
    return false;
  }
  if (signatureHeader.length !== secret.length) {
    return false;
  }
  const a = Buffer.from(signatureHeader);
  const b = Buffer.from(secret);
  if (a.length !== b.length) {
    return false;
  }
  return timingSafeEqual(a, b);
}
