"use client";

import { useEffect, useState } from "react";
import { Wifi, WifiOff, AlertTriangle, CloudUpload } from "lucide-react";
import { countPendingOutbox } from "@/offline/outbox";
import { cn } from "@/lib/utils";
import { fr } from "@/i18n/fr";

type Status = "online" | "offline" | "pending" | "error";

type Props = {
  className?: string;
  pollMs?: number;
  hasError?: boolean;
  onOpenRejected?: () => void;
};

export function OfflineBadge({
  className,
  pollMs = 5_000,
  hasError = false,
  onOpenRejected,
}: Props) {
  // Always start "online" so SSR HTML matches the first client render.
  // Real navigator / IndexedDB state is applied after mount.
  const [mounted, setMounted] = useState(false);
  const [online, setOnline] = useState(true);
  const [pending, setPending] = useState(0);

  useEffect(() => {
    queueMicrotask(() => {
      setMounted(true);
      setOnline(navigator.onLine);
    });
    const syncOnline = () => setOnline(navigator.onLine);
    window.addEventListener("online", syncOnline);
    window.addEventListener("offline", syncOnline);
    return () => {
      window.removeEventListener("online", syncOnline);
      window.removeEventListener("offline", syncOnline);
    };
  }, []);

  useEffect(() => {
    if (!mounted) return;
    let cancelled = false;
    const tick = () => {
      void countPendingOutbox()
        .then((n) => {
          if (!cancelled) setPending(n);
        })
        .catch(() => {
          /* IndexedDB may be unavailable */
        });
    };
    tick();
    const id = window.setInterval(tick, pollMs);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [mounted, pollMs]);

  const status: Status = !mounted
    ? "online"
    : hasError
      ? "error"
      : !online
        ? "offline"
        : pending > 0
          ? "pending"
          : "online";

  const label =
    status === "online"
      ? fr.common.online
      : status === "offline"
        ? fr.common.offline
        : status === "pending"
          ? fr.offline.pending.replace("{n}", String(pending))
          : fr.offline.syncError;

  const Icon =
    status === "online"
      ? Wifi
      : status === "offline"
        ? WifiOff
        : status === "pending"
          ? CloudUpload
          : AlertTriangle;

  return (
    <button
      type="button"
      onClick={
        mounted && (status === "error" || pending > 0)
          ? onOpenRejected
          : undefined
      }
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium",
        status === "online" && "bg-emerald-100 text-emerald-900",
        status === "offline" && "bg-amber-100 text-amber-950",
        status === "pending" && "bg-sky-100 text-sky-950",
        status === "error" && "bg-red-100 text-red-900",
        className,
      )}
      aria-live="polite"
      suppressHydrationWarning
    >
      <Icon className="size-3.5" aria-hidden />
      <span>{label}</span>
    </button>
  );
}
