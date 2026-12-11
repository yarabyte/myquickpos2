"use client";

import { UserRound, UserRoundPlus, X } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { detachCustomerFromOrderAction } from "@/app/actions/vouchers";
import {
  CustomerIdentify,
  type CustomerHit,
} from "@/components/app/customer-identify";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { fr } from "@/i18n/fr";
import type { PosOrderCustomer } from "@/types/pos-ui";
import { cn } from "@/lib/utils";

type Props = {
  orderId: string;
  expectedVersion: number;
  customer: PosOrderCustomer | null | undefined;
  disabled?: boolean;
  onAttached: (customer: PosOrderCustomer, nextVersion: number) => void;
  onDetached: (nextVersion: number) => void;
  className?: string;
};

function label(c: PosOrderCustomer): string {
  return `${c.firstName ?? ""} ${c.lastName ?? ""}`.trim() || "—";
}

function initials(c: PosOrderCustomer): string {
  const a = (c.firstName ?? "").trim().charAt(0);
  const b = (c.lastName ?? "").trim().charAt(0);
  return `${a}${b}`.toUpperCase() || "?";
}

export function OrderCustomerBar({
  orderId,
  expectedVersion,
  customer,
  disabled,
  onAttached,
  onDetached,
  className,
}: Props) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  function handleAttached(hit: CustomerHit) {
    onAttached(
      {
        id: hit.id,
        customerNumber: hit.customerNumber,
        firstName: hit.firstName,
        lastName: hit.lastName,
      },
      expectedVersion + 1,
    );
    toast.success(fr.caisse.customerAttached);
    setOpen(false);
  }

  function detach() {
    startTransition(async () => {
      try {
        await detachCustomerFromOrderAction({
          orderId,
          expectedVersion,
        });
        onDetached(expectedVersion + 1);
        toast.success(fr.caisse.customerDetached);
      } catch {
        toast.error(fr.caisse.customerAttachFail);
      }
    });
  }

  return (
    <>
      <div className={cn("shrink-0", className)}>
        {customer ? (
          <div className="border-border bg-card flex items-center gap-2.5 rounded-xl border px-3 py-2.5 shadow-sm">
            <span
              className="bg-primary/10 text-primary flex size-10 shrink-0 items-center justify-center rounded-full text-xs font-semibold"
              aria-hidden
            >
              {initials(customer)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">
                {label(customer)}
              </p>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                <Badge
                  variant="outline"
                  className="font-mono text-[10px] tabular-nums"
                >
                  {customer.customerNumber ?? "—"}
                </Badge>
                <span className="text-muted-foreground text-[11px]">
                  {fr.caisse.customerLinked}
                </span>
              </div>
            </div>
            <div className="flex shrink-0 gap-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9"
                disabled={disabled || pending}
                onClick={() => {
                  setOpen(true);
                }}
              >
                {fr.caisse.customerChange}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="text-muted-foreground hover:text-destructive size-9"
                disabled={disabled || pending}
                aria-label={fr.caisse.customerDetach}
                onClick={detach}
              >
                <X className="size-4" />
              </Button>
            </div>
          </div>
        ) : (
          <Button
            type="button"
            variant="secondary"
            className="h-12 w-full justify-start gap-2.5 text-base"
            disabled={disabled || pending}
            onClick={() => {
              setOpen(true);
            }}
          >
            <span className="bg-background flex size-8 items-center justify-center rounded-full">
              <UserRoundPlus className="size-4" aria-hidden />
            </span>
            {fr.caisse.customerAttach}
          </Button>
        )}
      </div>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          side="bottom"
          className="mx-auto flex max-h-[min(85dvh,100svh)] w-full max-w-lg flex-col gap-4 px-4 pt-4"
        >
          <SheetHeader className="shrink-0 space-y-1 p-0 text-left">
            <SheetTitle className="flex items-center gap-2">
              <UserRound className="size-5" aria-hidden />
              {customer
                ? fr.caisse.customerChangeTitle
                : fr.caisse.customerAttachTitle}
            </SheetTitle>
            <SheetDescription>{fr.caisse.customerAttachHint}</SheetDescription>
          </SheetHeader>
          <div className="min-h-0 flex-1 overflow-y-auto pb-[max(1rem,env(safe-area-inset-bottom))]">
            <CustomerIdentify
              compact
              orderId={orderId}
              expectedVersion={expectedVersion}
              onAttached={handleAttached}
            />
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
