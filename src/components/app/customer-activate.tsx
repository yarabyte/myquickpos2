"use client";

import Link from "next/link";
import { unstable_rethrow, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  activateCustomerByLinkAction,
  getCustomerMeAction,
} from "@/app/actions/customer-auth";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { fr } from "@/i18n/fr";

type ActivationResult = Awaited<
  ReturnType<typeof activateCustomerByLinkAction>
>;

const activationInflight = new Map<string, Promise<ActivationResult>>();

function startActivation(token: string): Promise<ActivationResult> {
  const existing = activationInflight.get(token);
  if (existing) return existing;
  const pending = activateCustomerByLinkAction({ token });
  activationInflight.set(token, pending);
  return pending;
}

export function CustomerActivate({ token }: { token: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function openSpace() {
      try {
        const res = await startActivation(token);
        if (cancelled || !res) return;
        if (res.reason === "INVALID") {
          const me = await getCustomerMeAction();
          if (cancelled) return;
          if (me.ok) {
            router.replace("/c");
            return;
          }
        }
        setError(
          res.reason === "RATE_LIMIT"
            ? fr.client.activateRateLimit
            : fr.client.activateInvalid,
        );
      } catch (error) {
        unstable_rethrow(error);
        if (cancelled) return;
        setError(fr.client.activateInvalid);
      }
    }

    void openSpace();
    return () => {
      cancelled = true;
    };
  }, [router, token]);

  return (
    <main className="bg-muted/30 mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-5 p-5">
      <h1 className="text-center text-2xl font-semibold tracking-tight">
        {fr.client.activateTitle}
      </h1>
      {error ? (
        <section className="border-border bg-card space-y-4 rounded-2xl border p-5 shadow-sm">
          <p className="text-muted-foreground text-sm leading-relaxed">
            {error}
          </p>
          <Button asChild className="min-h-12 w-full">
            <Link href="/c">{fr.client.activateFallback}</Link>
          </Button>
        </section>
      ) : (
        <section className="space-y-3">
          <p className="text-muted-foreground text-center text-sm">
            {fr.client.activatePending}
          </p>
          <Skeleton className="h-24 w-full rounded-2xl" />
        </section>
      )}
    </main>
  );
}
