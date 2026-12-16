"use client";

import { useEffect, useState } from "react";
import {
  hubOrderToPos,
  listCashierHubOrders,
  pushLanSnapshot,
  rememberRelayActor,
  replayDevice,
} from "@/lib/lan-relay";
import type { PosOrder } from "@/types/pos-ui";

/** While the cashier is online, refresh the relay catalog and its open tickets. */
export function useLanCashierBridge(enabled: boolean): PosOrder[] {
  const [orders, setOrders] = useState<PosOrder[]>([]);

  useEffect(() => {
    if (!enabled) return;
    let stop = false;
    let ticks = 0;

    const pull = async () => {
      ticks += 1;
      await rememberRelayActor();
      if (ticks === 1 || ticks % 12 === 0) {
        try {
          await pushLanSnapshot();
        } catch {
          /* server or relay down */
        }
      }
      if (ticks === 1 || ticks % 4 === 0) {
        try {
          await replayDevice("cashier");
        } catch {
          /* retried on the next tick */
        }
      }
      try {
        const list = await listCashierHubOrders();
        if (!stop) setOrders(list.map(hubOrderToPos));
      } catch {
        /* keep the previous list */
      }
    };

    void pull();
    const timer = window.setInterval(() => {
      void pull();
    }, 5_000);
    const onOnline = () => {
      void replayDevice("cashier");
    };
    window.addEventListener("online", onOnline);
    return () => {
      stop = true;
      window.clearInterval(timer);
      window.removeEventListener("online", onOnline);
    };
  }, [enabled]);

  return orders;
}
