import { describe, expect, it } from "vitest";
import {
  WhatsAppPriority,
  sortByPriorityThenFifo,
} from "@/server/domain/whatsapp-priority";

describe("priorités WhatsApp", () => {
  it("ordonne OTP > transactionnel > fidélité > campagne, FIFO à égalité", () => {
    const sorted = sortByPriorityThenFifo([
      {
        id: "camp",
        priority: WhatsAppPriority.CAMPAIGN,
        createdAt: new Date("2026-03-09T10:00:00Z"),
      },
      {
        id: "otp-late",
        priority: WhatsAppPriority.OTP,
        createdAt: new Date("2026-03-09T10:02:00Z"),
      },
      {
        id: "otp-early",
        priority: WhatsAppPriority.OTP,
        createdAt: new Date("2026-03-09T10:01:00Z"),
      },
      {
        id: "tx",
        priority: WhatsAppPriority.TRANSACTIONAL,
        createdAt: new Date("2026-03-09T09:00:00Z"),
      },
      {
        id: "loy",
        priority: WhatsAppPriority.LOYALTY,
        createdAt: new Date("2026-03-09T08:00:00Z"),
      },
    ]);

    expect(sorted.map((m) => m.id)).toEqual([
      "otp-early",
      "otp-late",
      "tx",
      "loy",
      "camp",
    ]);
  });
});
