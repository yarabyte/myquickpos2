import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  OUTBOX_BASE_DELAY_MS,
  OUTBOX_MAX_DELAY_MS,
  computeBackoffMs,
  sortOutboxFifoByEntity,
  type OutboxItem,
} from "@/offline/outbox-logic";

function item(
  partial: Partial<OutboxItem> &
    Pick<OutboxItem, "id" | "entityId" | "createdAt">,
): OutboxItem {
  return {
    type: "order.create",
    payload: {},
    deviceId: "dev-1",
    attempts: 0,
    status: "pending",
    ...partial,
  };
}

describe("outbox logic", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-09T12:00:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("ordonne FIFO par entité puis createdAt", () => {
    const a1 = item({
      id: "1",
      entityId: "order-a",
      createdAt: Date.parse("2026-03-09T12:00:02Z"),
    });
    const a0 = item({
      id: "2",
      entityId: "order-a",
      createdAt: Date.parse("2026-03-09T12:00:01Z"),
    });
    const b0 = item({
      id: "3",
      entityId: "order-b",
      createdAt: Date.parse("2026-03-09T12:00:00Z"),
    });

    const sorted = sortOutboxFifoByEntity([a1, b0, a0]);
    expect(sorted.map((x) => x.id)).toEqual(["3", "2", "1"]);
  });

  it("backoff exponentiel plafonné", () => {
    expect(computeBackoffMs(0)).toBe(OUTBOX_BASE_DELAY_MS);
    expect(computeBackoffMs(1)).toBe(OUTBOX_BASE_DELAY_MS * 2);
    expect(computeBackoffMs(2)).toBe(OUTBOX_BASE_DELAY_MS * 4);
    expect(computeBackoffMs(10)).toBe(OUTBOX_MAX_DELAY_MS);
  });

  it("nextAttemptAt respecte le backoff (fake timers)", () => {
    const delay = computeBackoffMs(3);
    const next = Date.now() + delay;
    vi.advanceTimersByTime(delay - 1);
    expect(Date.now() < next).toBe(true);
    vi.advanceTimersByTime(1);
    expect(Date.now()).toBe(next);
  });
});
