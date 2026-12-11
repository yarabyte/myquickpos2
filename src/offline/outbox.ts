"use client";

import {
  markAttemptFailure,
  readyForFlush,
  type OutboxItem,
} from "@/offline/outbox-logic";
import { getOfflineDb, type LocalOutboxRow } from "@/offline/db";
import {
  clearElevationPin,
  storeElevationPin,
  takeElevationPin,
} from "@/offline/elevation-pin-vault";
import { isOfflineElevationAction } from "@/server/domain/offline-elevation";
import type { SyncOpResult } from "@/offline/sync-types";

function toItem(row: LocalOutboxRow): OutboxItem {
  return {
    id: row.id,
    type: row.type,
    payload: row.payload,
    deviceId: row.deviceId,
    entityId: row.entityId,
    createdAt: row.createdAt,
    attempts: row.attempts,
    status: row.status,
    ...(row.lastError !== undefined ? { lastError: row.lastError } : {}),
    ...(row.nextAttemptAt !== undefined
      ? { nextAttemptAt: row.nextAttemptAt }
      : {}),
    ...(row.baseVersion !== undefined ? { baseVersion: row.baseVersion } : {}),
  };
}

/** Strip manager PIN from payload before IndexedDB; keep it in memory vault. */
function sanitizePayloadForStorage(
  operationId: string,
  type: string,
  payload: unknown,
): unknown {
  if (
    !isOfflineElevationAction(type) ||
    !payload ||
    typeof payload !== "object" ||
    Array.isArray(payload)
  ) {
    return payload;
  }
  const copy = { ...(payload as Record<string, unknown>) };
  const pin =
    typeof copy.managerPinProof === "string"
      ? copy.managerPinProof
      : typeof copy.managerPin === "string"
        ? copy.managerPin
        : undefined;
  if (pin && /^\d{4}$/.test(pin)) {
    storeElevationPin(operationId, pin);
  }
  delete copy.managerPinProof;
  delete copy.managerPin;
  return copy;
}

function attachElevationPin(
  operationId: string,
  type: string,
  payload: unknown,
): unknown {
  if (!isOfflineElevationAction(type)) {
    return payload;
  }
  const pin = takeElevationPin(operationId);
  if (!pin) {
    return payload;
  }
  const base =
    payload && typeof payload === "object" && !Array.isArray(payload)
      ? { ...(payload as Record<string, unknown>) }
      : {};
  return { ...base, managerPinProof: pin };
}

export async function enqueueOutbox(input: {
  id: string;
  type: string;
  payload: unknown;
  deviceId: string;
  entityId: string;
  baseVersion?: number;
}): Promise<void> {
  const db = getOfflineDb();
  const safePayload = sanitizePayloadForStorage(
    input.id,
    input.type,
    input.payload,
  );
  await db.outbox.put({
    id: input.id,
    type: input.type,
    payload: safePayload,
    deviceId: input.deviceId,
    entityId: input.entityId,
    createdAt: Date.now(),
    attempts: 0,
    status: "pending",
    ...(input.baseVersion !== undefined
      ? { baseVersion: input.baseVersion }
      : {}),
  });
}

export async function countPendingOutbox(): Promise<number> {
  const db = getOfflineDb();
  return db.outbox.where("status").anyOf(["pending", "rejected"]).count();
}

export async function listRejectedOutbox(): Promise<LocalOutboxRow[]> {
  const db = getOfflineDb();
  return db.outbox.where("status").equals("rejected").toArray();
}

export async function flushOutbox(input: {
  deviceId: string;
  postBatch: (body: unknown) => Promise<{ results: SyncOpResult[] }>;
}): Promise<{ flushed: number; rejected: number }> {
  const db = getOfflineDb();
  const pending = await db.outbox.where("status").anyOf(["pending"]).toArray();
  const ready = readyForFlush(pending.map(toItem)).filter(
    (item) => item.deviceId === input.deviceId,
  );

  if (ready.length === 0) {
    return { flushed: 0, rejected: 0 };
  }

  const batch = ready.slice(0, 50);
  for (const item of batch) {
    await db.outbox.update(item.id, { status: "syncing" });
  }

  const operations = batch.map((item) => ({
    id: item.id,
    type: item.type,
    payload: attachElevationPin(item.id, item.type, item.payload),
    deviceId: item.deviceId,
    createdAt: new Date(item.createdAt).toISOString(),
    ...(item.baseVersion !== undefined
      ? { baseVersion: item.baseVersion }
      : {}),
  }));

  try {
    const response = await input.postBatch({
      deviceId: input.deviceId,
      operations,
    });

    let rejected = 0;
    for (const result of response.results) {
      if (result.status === "applied" || result.status === "duplicate") {
        clearElevationPin(result.id);
        await db.outbox.update(result.id, { status: "done" });
      } else {
        rejected += 1;
        // Re-store PIN if still in request payload for a later retry after page stay.
        const op = operations.find((o) => o.id === result.id);
        const proof =
          op?.payload &&
          typeof op.payload === "object" &&
          !Array.isArray(op.payload) &&
          typeof (op.payload as { managerPinProof?: unknown })
            .managerPinProof === "string"
            ? (op.payload as { managerPinProof: string }).managerPinProof
            : undefined;
        if (proof && /^\d{4}$/.test(proof)) {
          storeElevationPin(result.id, proof);
        }
        await db.outbox.update(result.id, {
          status: "rejected",
          lastError: result.reason,
        });
      }
    }
    return { flushed: batch.length, rejected };
  } catch (error) {
    const message = error instanceof Error ? error.message : "SYNC_FAILED";
    for (const item of batch) {
      const op = operations.find((o) => o.id === item.id);
      const proof =
        op?.payload &&
        typeof op.payload === "object" &&
        !Array.isArray(op.payload) &&
        typeof (op.payload as { managerPinProof?: unknown }).managerPinProof ===
          "string"
          ? (op.payload as { managerPinProof: string }).managerPinProof
          : undefined;
      if (proof && /^\d{4}$/.test(proof)) {
        storeElevationPin(item.id, proof);
      }
      const failed = markAttemptFailure(item, message);
      await db.outbox.put({
        ...failed,
        payload: item.payload,
      } as LocalOutboxRow);
    }
    throw error;
  }
}

export function startOutboxPump(options: {
  deviceId: string;
  postBatch: (body: unknown) => Promise<{ results: SyncOpResult[] }>;
  intervalMs?: number;
}): () => void {
  const intervalMs = options.intervalMs ?? 15_000;
  let stopped = false;

  const tick = () => {
    if (stopped) return;
    void flushOutbox(options).catch(() => {
      /* backoff already recorded */
    });
  };

  const onOnline = () => {
    tick();
  };
  const onVisible = () => {
    if (document.visibilityState === "visible") tick();
  };

  window.addEventListener("online", onOnline);
  document.addEventListener("visibilitychange", onVisible);
  const timer = window.setInterval(tick, intervalMs);
  tick();

  return () => {
    stopped = true;
    window.removeEventListener("online", onOnline);
    document.removeEventListener("visibilitychange", onVisible);
    window.clearInterval(timer);
  };
}
