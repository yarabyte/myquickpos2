"use client";

import { Copy, QrCode, TabletSmartphone } from "lucide-react";
import { useEffect, useState, useTransition } from "react";
import QRCode from "qrcode";
import { toast } from "sonner";
import { createPairingAction } from "@/app/actions/devices";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fr } from "@/i18n/fr";
import { cn } from "@/lib/utils";

const timeFmt = new Intl.DateTimeFormat("fr-FR", {
  timeZone: "Africa/Douala",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

export function DevicePairingPanel() {
  const [name, setName] = useState("Tablette salle");
  const [kind, setKind] = useState<"TABLET" | "POS">("TABLET");
  const [code, setCode] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState<Date | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [pairUrl, setPairUrl] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!code) return;
    const origin = window.location.origin;
    const url = `${origin}/pair?code=${encodeURIComponent(code)}`;
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) setPairUrl(url);
    });
    void QRCode.toDataURL(url, {
      width: 220,
      margin: 1,
      errorCorrectionLevel: "M",
    }).then((dataUrl) => {
      if (!cancelled) setQrDataUrl(dataUrl);
    });
    return () => {
      cancelled = true;
    };
  }, [code]);

  return (
    <section className="border-border space-y-4 rounded-xl border p-4">
      <div className="flex items-start gap-3">
        <div className="bg-muted flex size-9 shrink-0 items-center justify-center rounded-full">
          <TabletSmartphone className="size-4" aria-hidden />
        </div>
        <div>
          <h2 className="text-sm font-semibold">{fr.devices.pairingTitle}</h2>
          <p className="text-muted-foreground text-xs">
            {fr.devices.pairingHint}
          </p>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
        <div className="space-y-1.5">
          <Label htmlFor="device-name">{fr.devices.name}</Label>
          <Input
            id="device-name"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
            }}
          />
        </div>
        <div
          className="bg-muted flex gap-1 rounded-lg p-1"
          role="group"
          aria-label="Type d’appareil"
        >
          <button
            type="button"
            className={cn(
              "rounded-md px-3 py-2 text-sm transition-colors",
              kind === "TABLET"
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
            onClick={() => {
              setKind("TABLET");
            }}
          >
            {fr.devices.kindTablet}
          </button>
          <button
            type="button"
            className={cn(
              "rounded-md px-3 py-2 text-sm transition-colors",
              kind === "POS"
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
            onClick={() => {
              setKind("POS");
            }}
          >
            {fr.devices.kindPos}
          </button>
        </div>
      </div>

      <Button
        type="button"
        disabled={pending || !name.trim()}
        onClick={() => {
          startTransition(async () => {
            try {
              const result = (await createPairingAction({
                name: name.trim(),
                kind,
              })) as { code: string; expiresAt: Date | string };
              setCode(result.code);
              setExpiresAt(new Date(result.expiresAt));
              toast.success(fr.devices.pairingCreated);
            } catch {
              toast.error(fr.common.error);
            }
          });
        }}
      >
        <QrCode className="size-4" aria-hidden />
        {fr.devices.generate}
      </Button>

      {code && pairUrl ? (
        <div className="bg-muted/30 grid gap-4 rounded-lg border border-dashed p-4 sm:grid-cols-[auto_1fr] sm:items-start">
          {qrDataUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- data URL QR
            <img
              src={qrDataUrl}
              alt="QR code d’appairage"
              className="bg-background size-[220px] rounded-md border p-2"
            />
          ) : (
            <div className="bg-muted size-[220px] animate-pulse rounded-md" />
          )}
          <div className="min-w-0 space-y-3">
            <div>
              <p className="text-muted-foreground text-xs font-medium">
                {fr.devices.pairingCode}
              </p>
              <code className="bg-background mt-1 block break-all rounded-md border p-2 font-mono text-xs">
                {code}
              </code>
            </div>
            <div>
              <p className="text-muted-foreground text-xs font-medium">
                {fr.devices.pairingLink}
              </p>
              <p className="mt-1 break-all font-mono text-xs">{pairUrl}</p>
            </div>
            {expiresAt ? (
              <p className="text-muted-foreground text-xs">
                {fr.devices.expiresAt.replace(
                  "{time}",
                  timeFmt.format(expiresAt),
                )}
              </p>
            ) : null}
            <p className="text-muted-foreground text-xs">
              {fr.devices.openPairHint}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(pairUrl);
                  toast.success(fr.devices.linkCopied);
                } catch {
                  toast.error(fr.common.error);
                }
              }}
            >
              <Copy className="size-3.5" aria-hidden />
              {fr.devices.copyLink}
            </Button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
