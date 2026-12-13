"use client";

import { useEffect, useRef } from "react";
import { TABLET_IDLE_LOCK_MS, isIdleExpired } from "@/server/domain/idle-lock";

const ACTIVITY_EVENTS = ["pointerdown", "keydown", "touchstart"] as const;

export function useIdleLock(
  enabled: boolean,
  onIdle: () => void,
  idleMs: number = TABLET_IDLE_LOCK_MS,
) {
  const onIdleRef = useRef(onIdle);

  useEffect(() => {
    onIdleRef.current = onIdle;
  }, [onIdle]);

  useEffect(() => {
    if (!enabled) return;

    let lastActivityAt = Date.now();

    function markActivity() {
      lastActivityAt = Date.now();
    }

    for (const eventName of ACTIVITY_EVENTS) {
      window.addEventListener(eventName, markActivity, { passive: true });
    }

    const timer = window.setInterval(() => {
      if (isIdleExpired(lastActivityAt, Date.now(), idleMs)) {
        onIdleRef.current();
        lastActivityAt = Date.now();
      }
    }, 1_000);

    return () => {
      window.clearInterval(timer);
      for (const eventName of ACTIVITY_EVENTS) {
        window.removeEventListener(eventName, markActivity);
      }
    };
  }, [enabled, idleMs]);
}
