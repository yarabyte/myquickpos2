"use client";

import { useState, useTransition } from "react";
import { requestElevationAction } from "@/app/actions/elevation";
import { PinPad } from "@/components/app/pin-pad";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type ManagerApprovalDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  action: string;
  entityId: string;
  amount?: number;
  onApproved: (tokenId: string) => void;
};

export function ManagerApprovalDialog({
  open,
  onOpenChange,
  action,
  entityId,
  amount,
  onApproved,
}: ManagerApprovalDialogProps) {
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(nextPin: string) {
    if (nextPin.length !== 4 || pending) return;
    startTransition(async () => {
      setError(null);
      try {
        const result = await requestElevationAction({
          managerPin: nextPin,
          action,
          entityId,
          ...(amount !== undefined ? { amount } : {}),
        });
        if (
          result &&
          typeof result === "object" &&
          "ok" in result &&
          result.ok === true &&
          "tokenId" in result
        ) {
          onApproved(String(result.tokenId));
          setPin("");
          onOpenChange(false);
          return;
        }
        setError("PIN manager invalide");
        setPin("");
      } catch {
        setError("Validation refusée");
        setPin("");
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Validation manager</DialogTitle>
          <DialogDescription>
            Saisissez le PIN manager pour autoriser cette action.
          </DialogDescription>
        </DialogHeader>
        <PinPad
          value={pin}
          disabled={pending}
          onChange={(value) => {
            setPin(value);
            setError(null);
            if (value.length === 4) {
              submit(value);
            }
          }}
        />
        {error ? (
          <p className="text-destructive text-center text-sm" role="alert">
            {error}
          </p>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
