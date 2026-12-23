"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { MoneyDisplay } from "@/components/app/money-display";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fr } from "@/i18n/fr";
import { computeChange } from "@/server/domain/change";
import { sumMoney, type Money } from "@/lib/money";
import { cn } from "@/lib/utils";

export type PaymentMethodCode =
  "CASH" | "ORANGE_MONEY" | "MTN_MOMO" | "CARD" | "COMPANY_ACCOUNT";

export type PaymentDraft = {
  method: PaymentMethodCode;
  amount: Money;
  reference?: string;
};

const QUICK_AMOUNTS: Money[] = [1000, 2000, 5000, 10000];

const METHODS: {
  code: PaymentMethodCode;
  label: string;
  hint: string;
  needsReference: boolean;
}[] = [
  { code: "CASH", label: fr.caisse.cash, hint: "F1", needsReference: false },
  {
    code: "ORANGE_MONEY",
    label: fr.caisse.orangeMoney,
    hint: "F2",
    needsReference: true,
  },
  {
    code: "MTN_MOMO",
    label: fr.caisse.mtnMomo,
    hint: "F3",
    needsReference: true,
  },
  { code: "CARD", label: fr.caisse.card, hint: "F4", needsReference: true },
  {
    code: "COMPANY_ACCOUNT",
    label: fr.caisse.companyAccount,
    hint: "F5",
    needsReference: false,
  },
];

type PaymentPadProps = {
  amountDue: Money;
  disabled?: boolean;
  allowCompanyAccount?: boolean;
  creditLimitWarning?: boolean;
  onCollect: (payments: PaymentDraft[]) => void;
  className?: string;
};

export function PaymentPad({
  amountDue,
  disabled = false,
  allowCompanyAccount = false,
  creditLimitWarning = false,
  onCollect,
  className,
}: PaymentPadProps) {
  const [activeMethodRaw, setActiveMethodRaw] =
    useState<PaymentMethodCode>("CASH");
  const [cashTendered, setCashTendered] = useState<Money>(amountDue);
  const [reference, setReference] = useState("");
  const [referenceAttempted, setReferenceAttempted] = useState(false);
  const [payments, setPayments] = useState<PaymentDraft[]>([]);

  const setActiveMethod = useCallback((code: PaymentMethodCode) => {
    setActiveMethodRaw(code);
    setReferenceAttempted(false);
  }, []);
  const activeMethod: PaymentMethodCode =
    !allowCompanyAccount && activeMethodRaw === "COMPANY_ACCOUNT"
      ? "CASH"
      : activeMethodRaw;

  const remaining = useMemo(() => {
    const paid = sumMoney(payments.map((p) => p.amount));
    return Math.max(0, amountDue - paid) as Money;
  }, [amountDue, payments]);

  const [cashSyncKey, setCashSyncKey] = useState(
    () => `${amountDue}:${remaining}`,
  );
  const nextCashSyncKey = `${amountDue}:${remaining}`;
  if (nextCashSyncKey !== cashSyncKey) {
    setCashSyncKey(nextCashSyncKey);
    setCashTendered(remaining > 0 ? remaining : amountDue);
  }

  const cashInsufficient =
    activeMethod === "CASH" && remaining > 0 && cashTendered < remaining;

  const change = useMemo(() => {
    if (activeMethod !== "CASH" || cashInsufficient) return 0 as Money;
    try {
      return computeChange(remaining, cashTendered);
    } catch {
      return 0 as Money;
    }
  }, [activeMethod, cashInsufficient, cashTendered, remaining]);

  const addQuickAmount = useCallback((delta: Money) => {
    setCashTendered((prev) => (prev + delta) as Money);
  }, []);

  const setExact = useCallback(() => {
    setCashTendered(remaining);
  }, [remaining]);

  const activeMeta = METHODS.find((m) => m.code === activeMethod);
  const referenceMissing =
    Boolean(activeMeta?.needsReference) && reference.trim().length === 0;
  const showReferenceError = referenceAttempted && referenceMissing;

  const collect = useCallback(() => {
    const methodMeta = METHODS.find((m) => m.code === activeMethod);
    if (methodMeta?.needsReference && !reference.trim()) {
      setReferenceAttempted(true);
      toast.error(fr.caisse.referenceRequired);
      return;
    }
    if (activeMethod === "CASH" && cashTendered < remaining) {
      toast.error(fr.caisse.insufficientCash);
      return;
    }
    const batch = [...payments];
    if (remaining > 0) {
      const draft: PaymentDraft = {
        method: activeMethod,
        // Espèces : on enregistre le reste dû ; le rendu est informatif.
        amount: remaining,
      };
      if (methodMeta?.needsReference) {
        draft.reference = reference.trim();
      }
      if (draft.amount > 0) {
        batch.push(draft);
      }
    }
    const paidTotal = sumMoney(batch.map((p) => p.amount));
    if (paidTotal < amountDue) {
      toast.error(fr.caisse.insufficientCash);
      return;
    }
    if (batch.length === 0 && amountDue !== 0) return;
    onCollect(batch);
    setPayments([]);
    setReferenceAttempted(false);
    setCashTendered(amountDue);
  }, [
    payments,
    remaining,
    activeMethod,
    cashTendered,
    reference,
    onCollect,
    amountDue,
    setReferenceAttempted,
  ]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (disabled) return;
      if (event.key === "F1") {
        event.preventDefault();
        setActiveMethod("CASH");
      }
      if (event.key === "F2") {
        event.preventDefault();
        setActiveMethod("ORANGE_MONEY");
      }
      if (event.key === "F3") {
        event.preventDefault();
        setActiveMethod("MTN_MOMO");
      }
      if (event.key === "F4") {
        event.preventDefault();
        setActiveMethod("CARD");
      }
      if (event.key === "F5" && allowCompanyAccount) {
        event.preventDefault();
        setActiveMethod("COMPANY_ACCOUNT");
      }
      if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        collect();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [allowCompanyAccount, collect, disabled, setActiveMethod]);

  const visibleMethods = METHODS.filter(
    (m) => m.code !== "COMPANY_ACCOUNT" || allowCompanyAccount,
  );

  return (
    <aside className={cn("flex flex-col gap-4", className)}>
      <div className="bg-muted/40 border-border rounded-xl border px-4 py-3">
        <p className="text-muted-foreground text-sm">{fr.caisse.amountDue}</p>
        <MoneyDisplay amount={remaining} size="xl" className="mt-1 block" />
      </div>

      {creditLimitWarning && allowCompanyAccount ? (
        <p
          className="bg-warning/15 text-warning-foreground rounded-md px-3 py-2 text-sm"
          role="alert"
        >
          {fr.caisse.creditLimitWarning}
        </p>
      ) : null}

      <div className="grid grid-cols-3 gap-2">
        {QUICK_AMOUNTS.map((amount) => (
          <Button
            key={amount}
            type="button"
            variant="secondary"
            disabled={disabled}
            className="h-12 text-base tabular-nums"
            onClick={() => {
              addQuickAmount(amount);
            }}
          >
            {amount / 1000}k
          </Button>
        ))}
        <Button
          type="button"
          variant="outline"
          disabled={disabled}
          className="h-12"
          onClick={setExact}
        >
          {fr.caisse.exact}
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-2">
        {visibleMethods.map((method) => (
          <Button
            key={method.code}
            type="button"
            variant={activeMethod === method.code ? "default" : "outline"}
            disabled={disabled}
            className={cn(
              "h-12 justify-between px-3",
              method.code === "COMPANY_ACCOUNT" &&
                activeMethod !== method.code &&
                "border-accent/50",
            )}
            onClick={() => {
              setActiveMethod(method.code);
            }}
          >
            <span className="truncate text-left">{method.label}</span>
            <span
              className={cn(
                "text-xs",
                activeMethod === method.code
                  ? "text-primary-foreground/80"
                  : "text-muted-foreground",
              )}
            >
              {method.hint}
            </span>
          </Button>
        ))}
      </div>

      {activeMethod === "CASH" ? (
        <div className="space-y-2">
          <Label htmlFor="cash-tendered">Montant remis</Label>
          <Input
            id="cash-tendered"
            type="number"
            inputMode="numeric"
            min={0}
            step={100}
            disabled={disabled}
            value={cashTendered}
            onChange={(e) => {
              const next = Number.parseInt(e.target.value, 10);
              setCashTendered(Number.isFinite(next) && next >= 0 ? next : 0);
            }}
            className="text-lg tabular-nums"
          />
        </div>
      ) : null}

      {activeMeta?.needsReference ? (
        <div className="space-y-2">
          <Label htmlFor="payment-ref">{fr.caisse.reference}</Label>
          <Input
            id="payment-ref"
            disabled={disabled}
            value={reference}
            onChange={(e) => {
              setReference(e.target.value);
            }}
            autoComplete="off"
            placeholder={fr.caisse.referencePlaceholder}
            aria-invalid={showReferenceError}
            className={cn(
              showReferenceError &&
                "border-destructive focus-visible:ring-destructive",
            )}
          />
          {showReferenceError ? (
            <p className="text-destructive text-xs" role="alert">
              {fr.caisse.referenceRequired}
            </p>
          ) : null}
        </div>
      ) : null}

      {activeMethod === "CASH" ? (
        cashInsufficient ? (
          <div
            className="bg-destructive/10 border-destructive/40 text-destructive rounded-xl border px-4 py-3 text-center"
            aria-live="assertive"
            role="alert"
          >
            <p className="text-sm font-medium">{fr.caisse.insufficientCash}</p>
            <p className="mt-1 text-xs opacity-80">
              {fr.caisse.amountDue}{" "}
              <span className="tabular-nums font-semibold">
                {remaining.toLocaleString("fr-FR")} XAF
              </span>
            </p>
          </div>
        ) : (
          <div
            className="bg-accent/10 border-accent/30 rounded-xl border px-4 py-3 text-center"
            aria-live="assertive"
            role="status"
          >
            <p className="text-muted-foreground text-sm">{fr.caisse.change}</p>
            <MoneyDisplay
              amount={change}
              size="xl"
              className="mt-1 block text-[2.5rem] leading-none"
            />
          </div>
        )
      ) : null}

      <Button
        type="button"
        size="lg"
        className="h-14 text-lg font-semibold"
        disabled={
          disabled || cashInsufficient || (amountDue > 0 && remaining <= 0)
        }
        onClick={collect}
      >
        {fr.caisse.collect}
      </Button>
    </aside>
  );
}
