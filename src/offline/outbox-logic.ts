export const OUTBOX_BASE_DELAY_MS = 1_000;
export const OUTBOX_MAX_DELAY_MS = 60_000;
export const OUTBOX_FLUSH_INTERVAL_MS = 15_000;

export type OutboxStatus = "pending" | "syncing" | "rejected" | "done";

export type OutboxItem = {
  id: string;
  type: string;
  payload: unknown;
  deviceId: string;
  entityId: string;
  createdAt: number;
  attempts: number;
  status: OutboxStatus;
  lastError?: string;
  nextAttemptAt?: number;
  baseVersion?: number;
};

export function computeBackoffMs(attempts: number): number {
  const exp = Math.min(
    OUTBOX_MAX_DELAY_MS,
    OUTBOX_BASE_DELAY_MS * 2 ** Math.max(0, attempts),
  );
  return exp;
}

/** FIFO global by createdAt, stable within the same entity. */
export function sortOutboxFifoByEntity(items: OutboxItem[]): OutboxItem[] {
  return [...items].sort((a, b) => {
    if (a.entityId === b.entityId) {
      return a.createdAt - b.createdAt || a.id.localeCompare(b.id);
    }
    return a.createdAt - b.createdAt || a.entityId.localeCompare(b.entityId);
  });
}

export function readyForFlush(
  items: OutboxItem[],
  now: number = Date.now(),
): OutboxItem[] {
  return sortOutboxFifoByEntity(items).filter(
    (item) =>
      item.status === "pending" &&
      (item.nextAttemptAt === undefined || item.nextAttemptAt <= now),
  );
}

export function markAttemptFailure(
  item: OutboxItem,
  error: string,
  now: number = Date.now(),
): OutboxItem {
  const attempts = item.attempts + 1;
  return {
    ...item,
    attempts,
    status: "pending",
    lastError: error,
    nextAttemptAt: now + computeBackoffMs(attempts),
  };
}
