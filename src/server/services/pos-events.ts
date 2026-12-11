import { EventEmitter } from "node:events";

export type PosEventType =
  "order.updated" | "table.updated" | "bill.requested" | "session.updated";

export type PosEvent = {
  type: PosEventType;
  payload: Record<string, unknown>;
};

type PosEventListener = (event: PosEvent) => void;

class PosEventBus extends EventEmitter {
  subscribe(listener: PosEventListener): () => void {
    this.on("pos", listener);
    return () => {
      this.off("pos", listener);
    };
  }

  publish(event: PosEvent): void {
    this.emit("pos", event);
  }
}

const globalForPos = globalThis as typeof globalThis & {
  __posEventBus?: PosEventBus;
};

export const posEvents: PosEventBus =
  globalForPos.__posEventBus ?? new PosEventBus();

/** Always pin on globalThis so Server Actions and the SSE route share one bus. */
globalForPos.__posEventBus = posEvents;
