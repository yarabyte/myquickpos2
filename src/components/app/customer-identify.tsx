"use client";

import dynamic from "next/dynamic";
import { ScanLine, Search, UserPlus } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
  createExpressCustomerAction,
  resolveCustomerQrAction,
  searchCustomersAction,
} from "@/app/actions/customers";
import { attachCustomerToOrderAction } from "@/app/actions/vouchers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fr } from "@/i18n/fr";
import { normalizePhone } from "@/lib/phone";
import { cn } from "@/lib/utils";

const QrScanner = dynamic(
  () => import("@/components/app/qr-scanner").then((m) => m.QrScanner),
  { ssr: false },
);

export type CustomerHit = {
  id: string;
  customerNumber: string | null;
  firstName: string | null;
  lastName: string | null;
  phoneMasked: string;
};

type Props = {
  onSelect?: (customer: CustomerHit) => void;
  orderId?: string;
  expectedVersion?: number;
  onAttached?: (customer: CustomerHit) => void;
  compact?: boolean;
  className?: string;
};

function toE164(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const candidate = trimmed.startsWith("+")
    ? trimmed
    : trimmed.startsWith("237")
      ? `+${trimmed}`
      : `+237${trimmed.replace(/^0+/, "")}`;
  return normalizePhone(candidate);
}

function displayName(h: CustomerHit): string {
  return `${h.firstName ?? ""} ${h.lastName ?? ""}`.trim() || "—";
}

export function CustomerIdentify({
  onSelect,
  orderId,
  expectedVersion,
  onAttached,
  compact = false,
  className,
}: Props) {
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<CustomerHit[]>([]);
  const [scan, setScan] = useState(false);
  const [pending, startTransition] = useTransition();
  const [expressOpen, setExpressOpen] = useState(false);
  const [expressError, setExpressError] = useState<string | null>(null);
  const [express, setExpress] = useState({
    phone: "",
    firstName: "",
    lastName: "",
  });

  function attachOrSelect(hit: CustomerHit) {
    void attachOrSelectAsync(hit);
  }

  async function attachOrSelectAsync(hit: CustomerHit): Promise<boolean> {
    onSelect?.(hit);
    if (orderId && expectedVersion !== undefined) {
      try {
        await attachCustomerToOrderAction({
          orderId,
          customerId: hit.id,
          expectedVersion,
        });
        onAttached?.(hit);
        return true;
      } catch {
        toast.error(fr.caisse.customerAttachFail);
        return false;
      }
    }
    onAttached?.(hit);
    return true;
  }

  return (
    <div className={cn("space-y-3", className)}>
      {!compact ? (
        <p className="text-sm font-medium">{fr.customers.identify}</p>
      ) : null}

      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <Search
            className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
            aria-hidden
          />
          <Input
            className="min-h-12 pl-9"
            placeholder={fr.customers.search}
            value={query}
            onChange={(e) => {
              const value = e.target.value;
              setQuery(value);
              if (value.trim().length < 2) {
                setHits([]);
                return;
              }
              startTransition(async () => {
                const res = await searchCustomersAction({ query: value });
                setHits(res);
              });
            }}
            aria-label={fr.common.search}
          />
        </div>
        <Button
          type="button"
          variant="outline"
          className="min-h-12 shrink-0 gap-1.5 px-3"
          onClick={() => {
            setScan(true);
          }}
        >
          <ScanLine className="size-4" aria-hidden />
          {fr.customers.scanQr}
        </Button>
      </div>

      {hits.length > 0 ? (
        <ul className="divide-border max-h-48 divide-y overflow-y-auto rounded-xl border">
          {hits.map((h) => (
            <li key={h.id}>
              <button
                type="button"
                disabled={pending}
                className="hover:bg-muted/50 flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors disabled:opacity-50"
                onClick={() => {
                  attachOrSelect(h);
                }}
              >
                <span
                  className="bg-primary/10 text-primary flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold"
                  aria-hidden
                >
                  {`${(h.firstName ?? "").charAt(0)}${(h.lastName ?? "").charAt(0)}`.toUpperCase() ||
                    "?"}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">
                    {displayName(h)}
                  </span>
                  <span className="text-muted-foreground block truncate text-xs tabular-nums">
                    {h.customerNumber ?? "—"} · {h.phoneMasked}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : query.trim().length >= 2 && !pending ? (
        <p className="text-muted-foreground text-center text-xs">
          {fr.customers.emptySearch}
        </p>
      ) : null}

      <Button
        type="button"
        variant="ghost"
        className="h-10 w-full justify-start gap-2 px-2"
        onClick={() => {
          setExpressOpen((v) => !v);
        }}
      >
        <UserPlus className="size-4" aria-hidden />
        {fr.customers.expressCreate}
      </Button>

      {expressOpen ? (
        <form
          className="border-border bg-muted/20 grid gap-3 rounded-xl border p-3"
          onSubmit={(e) => {
            e.preventDefault();
            startTransition(async () => {
              setExpressError(null);
              const e164 = toE164(express.phone);
              if (!e164) {
                setExpressError(fr.customers.errors.INVALID_PHONE);
                return;
              }
              const created = await createExpressCustomerAction({
                firstName: express.firstName.trim(),
                lastName: express.lastName.trim(),
                phone: e164,
              });
              if (!created.ok) {
                setExpressError(
                  fr.customers.errors[
                    created.reason as keyof typeof fr.customers.errors
                  ] ?? fr.common.error,
                );
                return;
              }
              const hit: CustomerHit = {
                id: created.id,
                customerNumber: created.customerNumber,
                firstName: express.firstName.trim(),
                lastName: express.lastName.trim(),
                phoneMasked: "••••",
              };
              setExpress({ phone: "", firstName: "", lastName: "" });
              setExpressOpen(false);
              attachOrSelect(hit);
            });
          }}
        >
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="express-first">{fr.customers.firstName}</Label>
              <Input
                id="express-first"
                className="min-h-11"
                value={express.firstName}
                onChange={(e) => {
                  setExpress((s) => ({ ...s, firstName: e.target.value }));
                }}
                required
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="express-last">{fr.customers.lastName}</Label>
              <Input
                id="express-last"
                className="min-h-11"
                value={express.lastName}
                onChange={(e) => {
                  setExpress((s) => ({ ...s, lastName: e.target.value }));
                }}
                required
              />
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="express-phone">{fr.customers.phone}</Label>
            <div className="flex gap-2">
              <span className="bg-muted text-muted-foreground flex items-center rounded-md px-3 text-sm tabular-nums">
                +237
              </span>
              <Input
                id="express-phone"
                className="min-h-11 min-w-0 flex-1"
                inputMode="tel"
                placeholder={fr.customers.phonePlaceholder}
                value={express.phone}
                onChange={(e) => {
                  setExpress((s) => ({ ...s, phone: e.target.value }));
                }}
                required
              />
            </div>
          </div>
          <Button type="submit" className="min-h-11" disabled={pending}>
            {fr.common.add}
          </Button>
          {expressError ? (
            <p className="text-destructive text-xs" role="alert">
              {expressError}
            </p>
          ) : null}
        </form>
      ) : null}

      {scan ? (
        <QrScanner
          title={fr.customers.identify}
          hint={fr.customers.scanCustomerHint}
          manualPlaceholder={fr.customers.scanCustomerManual}
          onClose={() => {
            setScan(false);
          }}
          onScan={async (token) => {
            try {
              const customer = await resolveCustomerQrAction({ token });
              const hit: CustomerHit = {
                id: customer.id,
                customerNumber: customer.customerNumber,
                firstName: customer.firstName,
                lastName: customer.lastName,
                phoneMasked: "••••",
              };
              setHits([hit]);
              setQuery(customer.customerNumber ?? "");
              const attached = await attachOrSelectAsync(hit);
              if (!attached) {
                return { ok: false, message: fr.caisse.customerAttachFail };
              }
              return { ok: true };
            } catch {
              toast.error(fr.customers.qrInvalid);
              setHits([]);
              return { ok: false, message: fr.customers.qrInvalid };
            }
          }}
        />
      ) : null}
    </div>
  );
}
