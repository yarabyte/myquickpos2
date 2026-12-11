import { describe, expect, it } from "vitest";
import {
  WHATSAPP_BASE_BACKOFF_MS,
  WHATSAPP_MAX_ATTEMPTS,
  WHATSAPP_MAX_BACKOFF_MS,
  computeWhatsAppBackoffMs,
  nextAttemptAt,
  shouldGiveUp,
} from "@/server/domain/whatsapp-backoff";

describe("backoff WhatsApp", () => {
  it("applique un backoff exponentiel plafonné", () => {
    expect(computeWhatsAppBackoffMs(0)).toBe(WHATSAPP_BASE_BACKOFF_MS);
    expect(computeWhatsAppBackoffMs(1)).toBe(WHATSAPP_BASE_BACKOFF_MS * 2);
    expect(computeWhatsAppBackoffMs(2)).toBe(WHATSAPP_BASE_BACKOFF_MS * 4);
    expect(computeWhatsAppBackoffMs(20)).toBe(WHATSAPP_MAX_BACKOFF_MS);
  });

  it("calcule nextAttemptAt", () => {
    const now = new Date("2026-03-09T12:00:00Z");
    expect(nextAttemptAt(0, now).toISOString()).toBe(
      new Date(now.getTime() + WHATSAPP_BASE_BACKOFF_MS).toISOString(),
    );
  });

  it("abandonne après le plafond d'essais", () => {
    expect(shouldGiveUp(WHATSAPP_MAX_ATTEMPTS - 1)).toBe(false);
    expect(shouldGiveUp(WHATSAPP_MAX_ATTEMPTS)).toBe(true);
  });
});
