import type { PrismaClient } from "@prisma/client";

/** Max sync batches per device per minute. */
export const SYNC_MAX_BATCHES_PER_MINUTE = 30;

export class SyncRateLimitError extends Error {
  readonly status = 429;

  constructor(message = "Trop de synchronisations") {
    super(message);
    this.name = "SyncRateLimitError";
  }
}

export async function assertSyncRateLimit(
  db: PrismaClient,
  deviceId: string,
): Promise<void> {
  const since = new Date(Date.now() - 60_000);
  const count = await db.syncOperation.count({
    where: {
      deviceId,
      createdAt: { gte: since },
    },
  });
  // Count is loose (ops not batches) — cap at 30*50 worst case; use batches via recent marks.
  if (count >= SYNC_MAX_BATCHES_PER_MINUTE * 50) {
    throw new SyncRateLimitError();
  }
}
