"use client";

import dynamic from "next/dynamic";
import { ScanLine } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { applyVoucherToOrderAction } from "@/app/actions/vouchers";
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
import { fr } from "@/i18n/fr";

const QrScanner = dynamic(
  () => import("@/components/app/qr-scanner").then((m) => m.QrScanner),
  { ssr: false },
);

type Props = {
  orderId: string;
  expectedVersion: number;
  disabled?: boolean;
  onApplied: () => void;
};

function voucherErrorMessage(reason: string): string {
  if (reason === "VOUCHER_NOT_REDEEMABLE") return fr.salle.voucherNeedAccept;
  return fr.salle.voucherInvalid;
}

export function VoucherValidatePanel({
  orderId,
  expectedVersion,
  disabled,
  onApplied,
}: Props) {
  const [open, setOpen] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  const [code, setCode] = useState("");
  const [pending, startTransition] = useTransition();

  function apply(raw: string) {
    const value = raw.trim();
    if (!value) return;
    startTransition(async () => {
      try {
        const applied = await applyVoucherToOrderAction({
          orderId,
          publicToken: value,
          expectedVersion,
        });
        if (!applied.ok) {
          toast.error(voucherErrorMessage(applied.reason));
          return;
        }
        toast.success(fr.salle.voucherApplied);
        setCode("");
        setScanOpen(false);
        setOpen(false);
        onApplied();
      } catch {
        toast.error(fr.salle.voucherInvalid);
      }
    });
  }

  return (
    <>
      <Button
        type="button"
        variant="secondary"
        className="h-12 w-full gap-2 text-base"
        disabled={disabled || pending}
        onClick={() => setOpen(true)}
      >
        <ScanLine className="size-4" aria-hidden />
        {fr.salle.voucherValidate}
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md gap-4">
          <DialogHeader>
            <DialogTitle>{fr.salle.voucherValidate}</DialogTitle>
            <DialogDescription>
              {fr.salle.voucherValidateHint}
            </DialogDescription>
          </DialogHeader>
          <Button
            type="button"
            className="h-12 w-full gap-2"
            disabled={pending}
            onClick={() => setScanOpen(true)}
          >
            <ScanLine className="size-4" aria-hidden />
            {fr.salle.voucherValidateScan}
          </Button>
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              apply(code);
            }}
          >
            <Input
              className="h-12 font-mono tracking-wider"
              placeholder={fr.salle.voucherValidateCode}
              value={code}
              autoCapitalize="characters"
              onChange={(e) => setCode(e.target.value)}
            />
            <DialogFooter>
              <Button
                type="submit"
                className="h-12 w-full"
                disabled={pending || code.trim().length < 6}
              >
                {fr.salle.voucherValidateSubmit}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {scanOpen ? (
        <QrScanner
          onScan={(value) => {
            apply(value);
          }}
          onClose={() => setScanOpen(false)}
        />
      ) : null}
    </>
  );
}
