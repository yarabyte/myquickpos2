"use client";

import { QrCode, RefreshCw, Trash2, Wifi, WifiOff } from "lucide-react";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  connectWasenderSessionAction,
  createWasenderSessionAction,
  deleteWasenderSessionAction,
  disconnectWasenderSessionAction,
  refreshWasenderQrAction,
  refreshWasenderStatusAction,
} from "@/app/actions/whatsapp-admin";
import { useConfirm } from "@/components/app/confirm-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fr } from "@/i18n/fr";
import { maskPhoneDisplay } from "@/lib/phone";

export type WasenderSessionView = {
  configured: boolean;
  credentialSource: "db" | "env" | "none";
  phone: string | null;
  status: string | null;
  providerSessionId: number | null;
  lastQrAt: string | null;
  qrDataUrl: string | null;
};

type WasenderSessionPanelProps = {
  initial: WasenderSessionView;
  onChanged?: (session: WasenderSessionView) => void;
};

function sessionErrorMessage(reason: string): string {
  const mapped =
    fr.whatsapp.sessionErrors[reason as keyof typeof fr.whatsapp.sessionErrors];
  return mapped ?? fr.common.error;
}

function statusLabel(status: string | null): string {
  if (!status) return fr.whatsapp.disconnected;
  if (status === "connected") return fr.whatsapp.connected;
  if (status === "NEED_SCAN") return fr.whatsapp.needScan;
  return fr.whatsapp.disconnected;
}

export function WasenderSessionPanel({
  initial,
  onChanged,
}: WasenderSessionPanelProps) {
  const confirm = useConfirm();
  const [session, setSession] = useState(initial);
  const [phone, setPhone] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [pending, startTransition] = useTransition();

  const [prevInitial, setPrevInitial] = useState(initial);
  if (initial !== prevInitial) {
    setPrevInitial(initial);
    setSession(initial);
  }

  useEffect(() => {
    if (
      session.credentialSource !== "db" ||
      !session.configured ||
      session.status === "connected"
    ) {
      return;
    }
    const id = window.setInterval(() => {
      void (async () => {
        try {
          const next = await refreshWasenderStatusAction({});
          setSession(next);
          onChanged?.(next);
        } catch {
          /* polling silencieux */
        }
      })();
    }, 3_000);
    return () => {
      window.clearInterval(id);
    };
  }, [session.configured, session.credentialSource, session.status, onChanged]);

  function apply(next: WasenderSessionView) {
    setSession(next);
    onChanged?.(next);
  }

  const isEnvOnly = session.credentialSource === "env";
  const isDb = session.credentialSource === "db";

  return (
    <section className="border-border space-y-4 rounded-xl border p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold">{fr.whatsapp.sessionTitle}</h2>
          <p className="text-muted-foreground mt-0.5 text-xs">
            {fr.whatsapp.sessionHint}
          </p>
        </div>
        {session.configured ? (
          <Badge
            variant="outline"
            className={
              session.status === "connected"
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                : session.status === "NEED_SCAN"
                  ? "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-400"
                  : "border-destructive/30 bg-destructive/10 text-destructive"
            }
          >
            {session.status === "connected" ? (
              <Wifi className="mr-1 size-3.5" aria-hidden />
            ) : (
              <WifiOff className="mr-1 size-3.5" aria-hidden />
            )}
            {statusLabel(session.status)}
            {isEnvOnly ? " · .env" : null}
          </Badge>
        ) : null}
      </div>

      {isEnvOnly ? (
        <div className="space-y-3">
          <p className="text-sm text-emerald-800 dark:text-emerald-400">
            {fr.whatsapp.sessionEnvActive}
          </p>
          {!showCreate ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setShowCreate(true);
              }}
            >
              {fr.whatsapp.sessionEnvCreateHint}
            </Button>
          ) : null}
        </div>
      ) : null}

      {(!session.configured || (isEnvOnly && showCreate)) && !isDb ? (
        <form
          className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            startTransition(async () => {
              try {
                const result = await createWasenderSessionAction({ phone });
                if (!result.ok) {
                  toast.error(sessionErrorMessage(result.reason));
                  return;
                }
                apply(result.session);
                setShowCreate(false);
                toast.success(fr.whatsapp.sessionCreated);
              } catch {
                toast.error(fr.common.error);
              }
            });
          }}
        >
          <div className="space-y-1">
            <Label htmlFor="wasender-phone">{fr.whatsapp.sessionPhone}</Label>
            <Input
              id="wasender-phone"
              inputMode="tel"
              autoComplete="tel"
              placeholder={fr.whatsapp.sessionPhonePlaceholder}
              value={phone}
              onChange={(e) => {
                setPhone(e.target.value);
              }}
            />
          </div>
          <Button type="submit" disabled={pending || phone.trim().length < 8}>
            {fr.whatsapp.createSession}
          </Button>
        </form>
      ) : null}

      {isDb ? (
        <div className="space-y-4">
          <p className="text-sm">
            <span className="text-muted-foreground">
              {fr.whatsapp.sessionConfigured}
              {" · "}
            </span>
            <span className="font-medium tabular-nums">
              {session.phone ? maskPhoneDisplay(session.phone) : "—"}
            </span>
          </p>

          {session.status === "NEED_SCAN" || session.qrDataUrl ? (
            <div className="flex flex-col items-center gap-3 sm:flex-row sm:items-start">
              <div className="border-border bg-background rounded-xl border p-3">
                {session.qrDataUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- data URL QR
                  <img
                    src={session.qrDataUrl}
                    alt={fr.whatsapp.scanQr}
                    width={280}
                    height={280}
                    className="size-[min(100%,280px)]"
                  />
                ) : (
                  <div className="text-muted-foreground flex size-[180px] flex-col items-center justify-center gap-2 text-center text-xs">
                    <QrCode className="size-8 opacity-50" aria-hidden />
                    {fr.whatsapp.waitingScan}
                  </div>
                )}
              </div>
              <div className="space-y-2 text-sm">
                <p className="font-medium">{fr.whatsapp.scanQr}</p>
                <p className="text-muted-foreground text-xs">
                  {fr.whatsapp.waitingScan}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={pending}
                  onClick={() => {
                    startTransition(async () => {
                      try {
                        const result = await refreshWasenderQrAction({});
                        if (!result.ok) {
                          toast.error(sessionErrorMessage(result.reason));
                          return;
                        }
                        apply(result.session);
                      } catch {
                        toast.error(fr.common.error);
                      }
                    });
                  }}
                >
                  <RefreshCw className="size-3.5" aria-hidden />
                  {fr.whatsapp.refreshQr}
                </Button>
              </div>
            </div>
          ) : null}

          <div className="flex flex-wrap gap-2">
            {session.status !== "connected" && !session.qrDataUrl ? (
              <Button
                type="button"
                size="sm"
                disabled={pending}
                onClick={() => {
                  startTransition(async () => {
                    try {
                      const result = await connectWasenderSessionAction({});
                      if (!result.ok) {
                        toast.error(sessionErrorMessage(result.reason));
                        return;
                      }
                      apply(result.session);
                    } catch {
                      toast.error(fr.common.error);
                    }
                  });
                }}
              >
                {fr.whatsapp.connectSession}
              </Button>
            ) : null}
            {session.status === "connected" ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={pending}
                onClick={() => {
                  startTransition(async () => {
                    try {
                      const result = await disconnectWasenderSessionAction({});
                      if (!result.ok) {
                        toast.error(sessionErrorMessage(result.reason));
                        return;
                      }
                      apply({
                        ...session,
                        status: "disconnected",
                        qrDataUrl: null,
                      });
                      toast.success(fr.whatsapp.sessionDisconnected);
                    } catch {
                      toast.error(fr.common.error);
                    }
                  });
                }}
              >
                {fr.whatsapp.disconnectSession}
              </Button>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-destructive hover:text-destructive"
              disabled={pending}
              onClick={() => {
                void (async () => {
                  const ok = await confirm({
                    title: fr.whatsapp.deleteSessionConfirmTitle,
                    description: fr.whatsapp.deleteSessionConfirmDescription,
                    confirmLabel: fr.whatsapp.deleteSession,
                    tone: "danger",
                  });
                  if (!ok) return;
                  startTransition(async () => {
                    try {
                      const result = await deleteWasenderSessionAction({});
                      if (!result.ok) {
                        toast.error(sessionErrorMessage(result.reason));
                        return;
                      }
                      apply(result.session);
                      toast.success(fr.whatsapp.sessionDeleted);
                    } catch {
                      toast.error(fr.common.error);
                    }
                  });
                })();
              }}
            >
              <Trash2 className="size-3.5" aria-hidden />
              {fr.whatsapp.deleteSession}
            </Button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
