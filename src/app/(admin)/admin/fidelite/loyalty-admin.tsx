"use client";

import { Gift, Loader2 } from "lucide-react";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  getLoyaltyRuleAction,
  saveLoyaltyRuleAction,
} from "@/app/actions/loyalty";
import { listProductsAction } from "@/app/actions/catalog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { fr } from "@/i18n/fr";
import { cn } from "@/lib/utils";

type BuffetProduct = { id: string; name: string };
type CountMode = "PER_COVER" | "PER_VISIT";

export function LoyaltyAdmin() {
  const [pending, startTransition] = useTransition();
  const [loading, setLoading] = useState(true);
  const [x, setX] = useState(5);
  const [y, setY] = useState(1);
  const [validity, setValidity] = useState(30);
  const [countMode, setCountMode] = useState<CountMode>("PER_COVER");
  const [countVouchers, setCountVouchers] = useState(false);
  const [productIds, setProductIds] = useState<string[]>([]);
  const [buffets, setBuffets] = useState<BuffetProduct[]>([]);

  useEffect(() => {
    let cancelled = false;
    startTransition(async () => {
      try {
        const [rule, products] = await Promise.all([
          getLoyaltyRuleAction({}).catch(() => null),
          listProductsAction({}),
        ]);
        if (cancelled) return;
        const buffetList = (
          products as Array<{ id: string; name: string; kind: string }>
        )
          .filter((p) => p.kind === "BUFFET")
          .map((p) => ({ id: p.id, name: p.name }));
        setBuffets(buffetList);
        if (rule) {
          setX(rule.x);
          setY(rule.y);
          setValidity(rule.rewardValidityDays);
          setCountMode(rule.countMode);
          setCountVouchers(rule.countVouchers);
          setProductIds([...rule.eligibleProductIds]);
        } else if (buffetList[0]) {
          setProductIds([buffetList[0].id]);
        }
      } catch {
        if (!cancelled) toast.error(fr.common.error);
      } finally {
        if (!cancelled) setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  function toggleProduct(id: string) {
    setProductIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  function save() {
    if (productIds.length === 0) {
      toast.error(fr.loyaltyProgram.selectAtLeastOne);
      return;
    }
    startTransition(async () => {
      try {
        await saveLoyaltyRuleAction({
          x,
          y,
          eligibleProductIds: productIds,
          rewardValidityDays: validity,
          countMode,
          countVouchers,
        });
        toast.success(fr.loyaltyProgram.saved);
      } catch {
        toast.error(fr.common.error);
      }
    });
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-28 w-full rounded-xl" />
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="border-border from-primary/10 via-card to-card relative overflow-hidden rounded-xl border bg-gradient-to-br p-5 shadow-sm">
        <div className="flex items-start gap-3">
          <div className="bg-primary/15 text-primary flex size-10 shrink-0 items-center justify-center rounded-full">
            <Gift className="size-5" aria-hidden />
          </div>
          <div className="min-w-0 space-y-1">
            <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
              {fr.loyaltyProgram.previewTitle}
            </p>
            <p className="text-lg font-semibold tracking-tight sm:text-xl">
              {fr.loyaltyProgram.preview
                .replace("{x}", String(x))
                .replace("{y}", String(y))}
            </p>
            <p className="text-muted-foreground text-sm">
              {fr.loyaltyProgram.previewValidity.replace(
                "{n}",
                String(validity),
              )}
            </p>
          </div>
        </div>
      </div>

      <form
        className="border-border bg-card space-y-6 rounded-xl border p-4 shadow-sm sm:p-6"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="loyalty-x">{fr.loyaltyProgram.bought}</Label>
            <Input
              id="loyalty-x"
              type="number"
              min={1}
              max={100}
              inputMode="numeric"
              value={x}
              onChange={(e) => {
                setX(Number(e.target.value) || 1);
              }}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="loyalty-y">{fr.loyaltyProgram.free}</Label>
            <Input
              id="loyalty-y"
              type="number"
              min={1}
              max={20}
              inputMode="numeric"
              value={y}
              onChange={(e) => {
                setY(Number(e.target.value) || 1);
              }}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="loyalty-validity">
              {fr.loyaltyProgram.validityDays}
            </Label>
            <Input
              id="loyalty-validity"
              type="number"
              min={1}
              max={365}
              inputMode="numeric"
              value={validity}
              onChange={(e) => {
                setValidity(Number(e.target.value) || 1);
              }}
            />
          </div>
        </div>

        <fieldset className="space-y-2">
          <legend className="mb-1 text-sm font-medium">
            {fr.loyaltyProgram.countMode}
          </legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {(
              [
                {
                  value: "PER_COVER" as const,
                  label: fr.loyaltyProgram.perCover,
                  hint: fr.loyaltyProgram.perCoverHint,
                },
                {
                  value: "PER_VISIT" as const,
                  label: fr.loyaltyProgram.perVisit,
                  hint: fr.loyaltyProgram.perVisitHint,
                },
              ] as const
            ).map((opt) => {
              const selected = countMode === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    setCountMode(opt.value);
                  }}
                  className={cn(
                    "rounded-lg border px-4 py-3 text-left transition-colors",
                    selected
                      ? "border-primary bg-primary/5 ring-primary/30 ring-1"
                      : "border-border hover:bg-muted/50",
                  )}
                  aria-pressed={selected}
                >
                  <span className="block text-sm font-medium">{opt.label}</span>
                  <span className="text-muted-foreground mt-0.5 block text-xs">
                    {opt.hint}
                  </span>
                </button>
              );
            })}
          </div>
        </fieldset>

        <label className="border-border hover:bg-muted/40 flex cursor-pointer items-start gap-3 rounded-lg border px-4 py-3 text-sm transition-colors">
          <input
            type="checkbox"
            className="border-input text-primary mt-0.5 size-4 rounded"
            checked={countVouchers}
            onChange={(e) => {
              setCountVouchers(e.target.checked);
            }}
          />
          <span>{fr.loyaltyProgram.countVouchers}</span>
        </label>

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">
            {fr.loyaltyProgram.eligibleProducts}
          </legend>
          {buffets.length === 0 ? (
            <p className="text-muted-foreground border-border rounded-lg border border-dashed py-8 text-center text-sm">
              {fr.loyaltyProgram.noBuffets}
            </p>
          ) : (
            <ul className="grid gap-2 sm:grid-cols-2">
              {buffets.map((b) => {
                const checked = productIds.includes(b.id);
                return (
                  <li key={b.id}>
                    <label
                      className={cn(
                        "flex cursor-pointer items-center gap-3 rounded-lg border px-4 py-3 text-sm transition-colors",
                        checked
                          ? "border-primary bg-primary/5"
                          : "border-border hover:bg-muted/40",
                      )}
                    >
                      <input
                        type="checkbox"
                        className="border-input text-primary size-4 rounded"
                        checked={checked}
                        onChange={() => {
                          toggleProduct(b.id);
                        }}
                      />
                      <span className="font-medium">{b.name}</span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
        </fieldset>

        <div className="flex justify-end border-t pt-4">
          <Button
            type="submit"
            disabled={
              pending || productIds.length === 0 || buffets.length === 0
            }
          >
            {pending ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : null}
            {fr.common.save}
          </Button>
        </div>
      </form>
    </div>
  );
}
