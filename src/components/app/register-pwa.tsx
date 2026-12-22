"use client";

import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { fr } from "@/i18n/fr";
import { ensureInstallPromptCapture } from "@/lib/pwa-install";

declare global {
  interface Window {
    __mqPendingSwUpdate?: boolean;
  }
}

/**
 * Registers the service worker with deferred activation:
 * waiting worker is applied only after PIN lock (caller calls applyPendingSwUpdate).
 */
export function RegisterPwa() {
  const registered = useRef(false);

  useEffect(() => {
    ensureInstallPromptCapture();
    if (registered.current) return;
    if (!("serviceWorker" in navigator)) return;

    // Dev: purge any leftover SW / caches that freeze or serve stale pages.
    if (process.env.NODE_ENV === "development") {
      registered.current = true;
      void navigator.serviceWorker.getRegistrations().then((regs) => {
        for (const reg of regs) {
          void reg.unregister();
        }
      });
      if ("caches" in window) {
        void caches.keys().then((keys) => {
          for (const key of keys) {
            void caches.delete(key);
          }
        });
      }
      return;
    }

    registered.current = true;

    void navigator.serviceWorker
      .register("/sw.js", { scope: "/" })
      .then((reg) => {
        reg.addEventListener("updatefound", () => {
          const worker = reg.installing;
          if (!worker) return;
          worker.addEventListener("statechange", () => {
            if (
              worker.state === "installed" &&
              navigator.serviceWorker.controller
            ) {
              window.__mqPendingSwUpdate = true;
              toast.message(fr.offline.newVersion);
            }
          });
        });
      })
      .catch(() => {
        /* ignore registration failures offline */
      });
  }, []);

  return null;
}

export async function applyPendingSwUpdate(): Promise<void> {
  if (!window.__mqPendingSwUpdate) return;
  const reg = await navigator.serviceWorker.getRegistration();
  if (reg?.waiting) {
    reg.waiting.postMessage({ type: "SKIP_WAITING" });
  }
  window.__mqPendingSwUpdate = false;
}
