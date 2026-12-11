"use client";

import {
  fetchAndStoreBootstrap,
  postSyncBatch,
} from "@/offline/bootstrap-client";
import { startOutboxPump } from "@/offline/outbox";
import { getOfflineDb } from "@/offline/db";

type Listener = (state: { deviceId: string | null; hasError: boolean }) => void;

let started = false;
let stopPump: (() => void) | undefined;
let deviceId: string | null = null;
let hasError = false;
const listeners = new Set<Listener>();

function emit() {
  for (const listener of listeners) {
    listener({ deviceId, hasError });
  }
}

export function subscribeOfflineRuntime(listener: Listener): () => void {
  listeners.add(listener);
  listener({ deviceId, hasError });
  return () => {
    listeners.delete(listener);
  };
}

export function ensureOfflineRuntime(): void {
  if (started || typeof window === "undefined") return;
  started = true;

  void (async () => {
    try {
      const data = await fetchAndStoreBootstrap();
      const db = getOfflineDb();
      const id =
        data?.device.id ?? String((await db.meta.get("deviceId"))?.value ?? "");
      if (!id) {
        hasError = true;
        emit();
        return;
      }
      deviceId = id;
      emit();
      stopPump = startOutboxPump({
        deviceId: id,
        postBatch: async (body) => {
          try {
            const res = await postSyncBatch(body);
            hasError = false;
            emit();
            return res;
          } catch (error) {
            hasError = true;
            emit();
            throw error;
          }
        },
      });
    } catch {
      hasError = true;
      emit();
    }
  })();
}

/** Test / logout helper */
export function resetOfflineRuntimeForTests(): void {
  stopPump?.();
  stopPump = undefined;
  started = false;
  deviceId = null;
  hasError = false;
  emit();
}
