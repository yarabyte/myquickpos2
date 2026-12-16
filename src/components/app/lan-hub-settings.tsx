"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fr } from "@/i18n/fr";
import {
  cashierHubUrl,
  decodePair,
  encodePair,
  isLocalHubUrl,
} from "@/lib/lan-relay-logic";
import {
  LanHubError,
  loadLanSettings,
  saveCashierPair,
  saveTabletPair,
} from "@/lib/lan-relay";

export function LanHubSettings({ mode }: { mode: "caisse" | "salle" }) {
  const [open, setOpen] = useState(false);
  const [publicUrl, setPublicUrl] = useState("");
  const [cashierToken, setCashierToken] = useState("");
  const [tabletToken, setTabletToken] = useState("");
  const [pairCode, setPairCode] = useState("");
  const [qr, setQr] = useState<{ pair: string; url: string } | null>(null);
  const [savedTablet, setSavedTablet] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancel = false;
    void loadLanSettings()
      .then((settings) => {
        if (cancel || !settings) return;
        setPublicUrl(settings.publicUrl);
        setSavedTablet(settings.tabletToken);
      })
      .catch(() => undefined);
    return () => {
      cancel = true;
    };
  }, [open]);

  const pair =
    isLocalHubUrl(publicUrl) && (tabletToken || savedTablet)
      ? encodePair(publicUrl.trim(), (tabletToken || savedTablet) ?? "")
      : null;

  useEffect(() => {
    if (!open || mode !== "caisse" || !pair) return;
    let cancel = false;
    void import("qrcode")
      .then((mod) => mod.toDataURL(pair, { margin: 1, width: 220 }))
      .then((url) => {
        if (!cancel) setQr({ pair, url });
      })
      .catch(() => undefined);
    return () => {
      cancel = true;
    };
  }, [open, mode, pair]);

  const qrSrc = qr && pair && qr.pair === pair ? qr.url : null;

  async function save() {
    try {
      if (mode === "salle") {
        const decoded = decodePair(pairCode);
        if (!decoded) {
          toast.error(fr.lan.invalid);
          return;
        }
        await saveTabletPair(decoded.url, decoded.token);
      } else {
        const settings = await loadLanSettings();
        const url = publicUrl.trim() || settings?.publicUrl || "";
        const cashier = cashierToken.trim() || settings?.cashierToken || "";
        const tablet = tabletToken.trim() || settings?.tabletToken || "";
        if (!isLocalHubUrl(url) || cashier.length < 16 || tablet.length < 16) {
          toast.error(fr.lan.invalid);
          return;
        }
        await saveCashierPair({
          publicUrl: url,
          cashierToken: cashier,
          tabletToken: tablet,
        });
        setSavedTablet(tablet);
      }
      toast.success(fr.lan.saved);
      setCashierToken("");
      setTabletToken("");
      setPairCode("");
    } catch (error) {
      toast.error(
        error instanceof LanHubError ? fr.lan.invalid : fr.common.error,
      );
    }
  }

  async function probe() {
    const url = publicUrl.trim();
    if (!isLocalHubUrl(url)) {
      toast.error(fr.lan.invalid);
      return;
    }
    try {
      const response = await fetch(`${cashierHubUrl(url)}/v1/health`, {
        cache: "no-store",
      });
      if (!response.ok) {
        toast.error(fr.lan.testDown);
        return;
      }
      toast.success(fr.lan.testOk);
    } catch {
      toast.error(fr.lan.testDown);
    }
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        className="h-11"
        onClick={() => setOpen(true)}
      >
        {fr.lan.open}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{fr.lan.title}</DialogTitle>
            <DialogDescription>{fr.lan.hint}</DialogDescription>
          </DialogHeader>
          {mode === "caisse" ? (
            <div className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="lan-url">{fr.lan.publicUrl}</Label>
                <Input
                  id="lan-url"
                  value={publicUrl}
                  placeholder={fr.lan.publicUrlHint}
                  autoComplete="off"
                  onChange={(event) => setPublicUrl(event.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="lan-cashier">{fr.lan.cashierToken}</Label>
                <Input
                  id="lan-cashier"
                  type="password"
                  value={cashierToken}
                  autoComplete="off"
                  onChange={(event) => setCashierToken(event.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="lan-tablet">{fr.lan.tabletToken}</Label>
                <Input
                  id="lan-tablet"
                  type="password"
                  value={tabletToken}
                  autoComplete="off"
                  onChange={(event) => setTabletToken(event.target.value)}
                />
              </div>
              {pair && qrSrc ? (
                <div className="space-y-2">
                  <p className="text-muted-foreground text-xs">
                    {fr.lan.qrHint}
                  </p>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={qrSrc}
                    alt={fr.lan.pairCode}
                    width={220}
                    height={220}
                    className="mx-auto rounded-md bg-white p-2"
                  />
                  <p className="break-all font-mono text-xs">{pair}</p>
                </div>
              ) : null}
            </div>
          ) : (
            <div className="space-y-1">
              <Label htmlFor="lan-pair">{fr.lan.pasteCode}</Label>
              <textarea
                id="lan-pair"
                value={pairCode}
                onChange={(event) => setPairCode(event.target.value)}
                className="border-input bg-background min-h-24 w-full rounded-md border px-3 py-2 font-mono text-xs"
                autoComplete="off"
              />
              <p className="text-muted-foreground text-xs">
                {fr.lan.hubUnreachable}
              </p>
            </div>
          )}
          <DialogFooter>
            {mode === "caisse" ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => void probe()}
              >
                {fr.lan.test}
              </Button>
            ) : null}
            <Button type="button" onClick={() => void save()}>
              {fr.lan.save}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
