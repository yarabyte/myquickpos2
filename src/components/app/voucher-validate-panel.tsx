"use client";

import dynamic from "next/dynamic";
import { ScanLine } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { applyVoucherToOrderAction } from "@/app/actions/vouchers";
import { Button } from "@/components/ui/button";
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
  const [scanOpen, setScanOpen] = useState(false);

  async function apply(
    raw: string,
  ): Promise<{ ok: boolean; message?: string }> {
    const value = raw.trim();
    if (!value) {
      return { ok: false, message: fr.salle.voucherInvalid };
    }
    try {
      const applied = await applyVoucherToOrderAction({
        orderId,
        publicToken: value,
        expectedVersion,
      });
      if (!applied.ok) {
        const message = voucherErrorMessage(applied.reason);
        toast.error(message);
        return { ok: false, message };
      }
      toast.success(fr.salle.voucherApplied);
      onApplied();
      return { ok: true };
    } catch {
      toast.error(fr.salle.voucherInvalid);
      return { ok: false, message: fr.salle.voucherInvalid };
    }
  }

  return (
    <>
      <Button
        type="button"
        variant="secondary"
        className="h-12 w-full gap-2 text-base"
        disabled={disabled}
        onClick={() => setScanOpen(true)}
      >
        <ScanLine className="size-4" aria-hidden />
        {fr.salle.voucherValidate}
      </Button>

      {scanOpen ? (
        <QrScanner
          title={fr.salle.voucherValidate}
          hint={fr.salle.voucherValidateHint}
          manualPlaceholder={fr.salle.voucherValidateCode}
          onScan={apply}
          onClose={() => setScanOpen(false)}
        />
      ) : null}
    </>
  );
}
