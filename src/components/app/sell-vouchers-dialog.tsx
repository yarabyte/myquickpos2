"use client";

import dynamic from "next/dynamic";
import { Minus, Plus, ScanLine, Ticket } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { v7 as uuidv7 } from "uuid";
import {
  activateReservedVoucherAction,
  sellPrepaidVouchersAction,
} from "@/app/actions/vouchers";
import { CustomerIdentify } from "@/components/app/customer-identify";
import { MoneyDisplay } from "@/components/app/money-display";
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
import { dispatchPrint } from "@/lib/dispatch-print";
import { formatMoney, type Money } from "@/lib/money";
import { cn } from "@/lib/utils";

const QrScanner = dynamic(
  () => import("@/components/app/qr-scanner").then((m) => m.QrScanner),
  { ssr: false },
);

type BuffetProduct = {
  id: string;
  name: string;
  priceTtc: Money;
};

type CustomerHit = {
  id: string;
  customerNumber: string | null;
  firstName: string | null;
  lastName: string | null;
  phoneMasked: string;
};

type Mode = "sell" | "activate";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  cashSessionId: string;
  buffetProducts: BuffetProduct[];
  onCompleted?: () => void;
};

function customerLabel(c: CustomerHit): string {
  const name = `${c.firstName ?? ""} ${c.lastName ?? ""}`.trim();
  const num = c.customerNumber ?? "";
  return [num, name].filter(Boolean).join(" · ") || c.phoneMasked;
}

export function SellVouchersDialog({
  open,
  onOpenChange,
  cashSessionId,
  buffetProducts,
  onCompleted,
}: Props) {
  const [pending, startTransition] = useTransition();
  const [mode, setMode] = useState<Mode>("sell");
  const [productId, setProductId] = useState(buffetProducts[0]?.id ?? "");
  const [qty, setQty] = useState(1);
  const [owner, setOwner] = useState<CustomerHit | null>(null);
  const [activateToken, setActivateToken] = useState("");
  const [scanActivate, setScanActivate] = useState(false);

  const selected = buffetProducts.find((p) => p.id === productId) ?? null;
  const total = selected ? selected.priceTtc * qty : 0;

  function reset() {
    setMode("sell");
    setProductId(buffetProducts[0]?.id ?? "");
    setQty(1);
    setOwner(null);
    setActivateToken("");
    setScanActivate(false);
  }

  function sell() {
    if (!selected) {
      toast.error(fr.caisse.voucherNoBuffet);
      return;
    }
    startTransition(async () => {
      try {
        const result = await sellPrepaidVouchersAction({
          productId: selected.id,
          quantity: qty,
          cashSessionId,
          idempotencyKey: uuidv7(),
          ...(owner ? { ownerCustomerId: owner.id } : {}),
        });
        const printResult = await dispatchPrint(
          "print" in result ? result.print : null,
        );
        toast.success(
          fr.caisse.voucherSold
            .replace("{n}", String(result.vouchers.length))
            .replace("{total}", formatMoney(result.totalTtc)),
        );
        if (printResult === "printed") {
          toast.success(fr.caisse.printOk);
        } else if (printResult === "printed_browser") {
          toast.success(fr.caisse.printBrowserOk);
        } else if (printResult === "agent_down") {
          toast.error(fr.caisse.printAgentDown);
        }
        onOpenChange(false);
        reset();
        onCompleted?.();
      } catch (err) {
        const msg = err instanceof Error ? err.message : "";
        if (msg.includes("PRODUCT_NOT_FOUND")) {
          toast.error(fr.caisse.voucherNoBuffet);
        } else if (msg.includes("SESSION_CLOSED")) {
          toast.error(fr.caisse.paymentErrors.SESSION_CLOSED);
        } else {
          toast.error(fr.common.error);
        }
      }
    });
  }

  async function activate(
    token: string,
  ): Promise<{ ok: boolean; message?: string }> {
    const publicToken = token.trim();
    if (publicToken.length < 10) {
      toast.error(fr.caisse.voucherInvalid);
      return { ok: false, message: fr.caisse.voucherInvalid };
    }
    try {
      await activateReservedVoucherAction({
        publicToken,
        cashSessionId,
        idempotencyKey: uuidv7(),
      });
      toast.success(fr.caisse.voucherActivated);
      onOpenChange(false);
      reset();
      onCompleted?.();
      return { ok: true };
    } catch {
      toast.error(fr.caisse.voucherInvalid);
      return { ok: false, message: fr.caisse.voucherInvalid };
    }
  }

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          onOpenChange(next);
          if (!next) reset();
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Ticket className="size-5" aria-hidden />
              {fr.caisse.voucherSellTitle}
            </DialogTitle>
            <DialogDescription>{fr.caisse.voucherSellHint}</DialogDescription>
          </DialogHeader>

          <div
            role="tablist"
            className="bg-muted grid grid-cols-2 gap-1 rounded-xl p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === "sell"}
              className={cn(
                "h-10 rounded-lg text-sm font-medium transition-colors",
                mode === "sell"
                  ? "bg-card text-foreground shadow-sm"
                  : "text-muted-foreground",
              )}
              onClick={() => {
                setMode("sell");
              }}
            >
              {fr.caisse.voucherSellTab}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "activate"}
              className={cn(
                "h-10 rounded-lg text-sm font-medium transition-colors",
                mode === "activate"
                  ? "bg-card text-foreground shadow-sm"
                  : "text-muted-foreground",
              )}
              onClick={() => {
                setMode("activate");
              }}
            >
              {fr.caisse.voucherActivateTab}
            </button>
          </div>

          {mode === "sell" ? (
            <div className="space-y-4 py-1">
              {buffetProducts.length === 0 ? (
                <p className="text-muted-foreground text-sm">
                  {fr.caisse.voucherNoBuffet}
                </p>
              ) : (
                <div className="space-y-2">
                  <Label>{fr.caisse.voucherProduct}</Label>
                  <ul className="grid gap-2">
                    {buffetProducts.map((p) => (
                      <li key={p.id}>
                        <button
                          type="button"
                          className={cn(
                            "border-border flex w-full items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors",
                            productId === p.id
                              ? "border-primary bg-primary/5"
                              : "hover:bg-muted/40",
                          )}
                          onClick={() => {
                            setProductId(p.id);
                          }}
                        >
                          <span className="font-medium">{p.name}</span>
                          <MoneyDisplay amount={p.priceTtc} size="sm" />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="space-y-2">
                <Label htmlFor="voucher-qty">{fr.caisse.voucherQty}</Label>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="size-11"
                    disabled={pending || qty <= 1}
                    aria-label={fr.salle.decreaseQty}
                    onClick={() => {
                      setQty((n) => Math.max(1, n - 1));
                    }}
                  >
                    <Minus className="size-4" />
                  </Button>
                  <Input
                    id="voucher-qty"
                    className="h-11 w-20 text-center text-lg tabular-nums"
                    inputMode="numeric"
                    value={qty}
                    onChange={(e) => {
                      const n = Number.parseInt(e.target.value, 10);
                      if (Number.isFinite(n)) {
                        setQty(Math.min(50, Math.max(1, n)));
                      }
                    }}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="size-11"
                    disabled={pending || qty >= 50}
                    aria-label={fr.salle.increaseQty}
                    onClick={() => {
                      setQty((n) => Math.min(50, n + 1));
                    }}
                  >
                    <Plus className="size-4" />
                  </Button>
                </div>
              </div>

              <div className="space-y-2">
                <Label>{fr.caisse.voucherOwner}</Label>
                {owner ? (
                  <div className="border-border flex items-center justify-between gap-2 rounded-xl border px-3 py-2">
                    <p className="min-w-0 truncate text-sm font-medium">
                      {customerLabel(owner)}
                    </p>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setOwner(null);
                      }}
                    >
                      {fr.common.cancel}
                    </Button>
                  </div>
                ) : (
                  <CustomerIdentify
                    onSelect={(c) => {
                      setOwner(c);
                    }}
                  />
                )}
                <p className="text-muted-foreground text-xs">
                  {fr.caisse.voucherOwnerOptional}
                </p>
              </div>

              <div className="bg-muted/40 flex items-center justify-between rounded-xl px-4 py-3">
                <span className="text-sm font-medium">
                  {fr.caisse.voucherTotal}
                </span>
                <MoneyDisplay amount={total} size="lg" />
              </div>
              <p className="text-muted-foreground text-xs">
                {fr.caisse.voucherCashOnly}
              </p>
            </div>
          ) : (
            <div className="space-y-3 py-1">
              <p className="text-muted-foreground text-sm">
                {fr.caisse.voucherActivateHint}
              </p>
              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  activate(activateToken);
                }}
              >
                <Input
                  placeholder={fr.caisse.voucherTokenPlaceholder}
                  value={activateToken}
                  onChange={(e) => {
                    setActivateToken(e.target.value);
                  }}
                  className="h-11"
                />
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 gap-1.5"
                  onClick={() => {
                    setScanActivate(true);
                  }}
                >
                  <ScanLine className="size-4" aria-hidden />
                  QR
                </Button>
                <Button type="submit" className="h-11" disabled={pending}>
                  {fr.caisse.voucherActivate}
                </Button>
              </form>
            </div>
          )}

          {mode === "sell" ? (
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  onOpenChange(false);
                }}
              >
                {fr.common.cancel}
              </Button>
              <Button
                type="button"
                disabled={pending || !selected || buffetProducts.length === 0}
                onClick={sell}
              >
                {fr.caisse.voucherConfirmSell}
              </Button>
            </DialogFooter>
          ) : null}
        </DialogContent>
      </Dialog>

      {scanActivate ? (
        <QrScanner
          title={fr.caisse.voucherActivate}
          hint={fr.caisse.voucherActivateHint}
          manualPlaceholder={fr.caisse.voucherTokenPlaceholder}
          onClose={() => {
            setScanActivate(false);
          }}
          onScan={async (token) => {
            setActivateToken(token);
            return activate(token);
          }}
        />
      ) : null}
    </>
  );
}
