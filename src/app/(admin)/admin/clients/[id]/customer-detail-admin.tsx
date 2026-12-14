"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useCallback, useEffect, useState, useTransition } from "react";
import { getCustomerDetailAction } from "@/app/actions/customers";
import { EmptyState } from "@/components/app/empty-state";
import { MoneyDisplay } from "@/components/app/money-display";
import { StatCard } from "@/components/app/stat-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { fr } from "@/i18n/fr";
import type { getCustomerAdminDetail } from "@/server/services/customers";

type Detail = Awaited<ReturnType<typeof getCustomerAdminDetail>>;

type InitialState =
  | { status: "ready"; detail: Detail }
  | { status: "missing" }
  | { status: "error" };

const doualaDateTime = new Intl.DateTimeFormat("fr-FR", {
  timeZone: "Africa/Douala",
  dateStyle: "medium",
  timeStyle: "short",
});

const doualaDate = new Intl.DateTimeFormat("fr-FR", {
  timeZone: "Africa/Douala",
  dateStyle: "medium",
});

function asDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value);
}

function formatDateTime(value: Date | string | null): string {
  if (!value) return "—";
  return doualaDateTime.format(asDate(value));
}

function formatDate(value: Date | string | null): string {
  if (!value) return "—";
  return doualaDate.format(asDate(value));
}

function displayName(detail: Detail): string {
  return `${detail.firstName ?? ""} ${detail.lastName ?? ""}`.trim() || "—";
}

function voucherStatusLabel(status: string): string {
  return (
    fr.customers.voucherStatus[
      status as keyof typeof fr.customers.voucherStatus
    ] ?? status
  );
}

function voucherKindLabel(kind: string): string {
  return (
    fr.customers.voucherKind[kind as keyof typeof fr.customers.voucherKind] ??
    kind
  );
}

export function CustomerDetailAdmin({
  customerId,
  initialState,
}: {
  customerId: string;
  initialState: InitialState;
}) {
  const [detail, setDetail] = useState<Detail | null>(
    initialState.status === "ready" ? initialState.detail : null,
  );
  const [missing, setMissing] = useState(initialState.status === "missing");
  const [failed, setFailed] = useState(initialState.status === "error");
  const [loaded, setLoaded] = useState(true);
  const [pending, startTransition] = useTransition();

  const reload = useCallback(() => {
    startTransition(async () => {
      try {
        const result = await getCustomerDetailAction({ id: customerId });
        if (!result.ok) {
          setDetail(null);
          setMissing(true);
          setFailed(false);
          return;
        }
        setDetail(result.detail);
        setMissing(false);
        setFailed(false);
      } catch {
        setDetail(null);
        setMissing(false);
        setFailed(true);
      } finally {
        setLoaded(true);
      }
    });
  }, [customerId]);

  useEffect(() => {
    if (initialState.status === "ready") return;
    reload();
  }, [initialState.status, reload]);

  if (!loaded) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-48" />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Skeleton className="h-24 rounded-xl" />
          <Skeleton className="h-24 rounded-xl" />
          <Skeleton className="h-24 rounded-xl" />
          <Skeleton className="h-24 rounded-xl" />
        </div>
        <Skeleton className="h-40 rounded-xl" />
      </div>
    );
  }

  if (missing || failed || !detail) {
    return (
      <div className="space-y-4">
        <Button type="button" variant="ghost" size="sm" asChild>
          <Link href="/admin/clients">
            <ArrowLeft className="size-4" aria-hidden />
            {fr.common.back}
          </Link>
        </Button>
        <EmptyState
          title={missing ? fr.customers.errors.NOT_FOUND : fr.common.error}
          actionLabel={fr.common.retry}
          onAction={reload}
        />
      </div>
    );
  }

  const birthday =
    detail.birthDay && detail.birthMonth
      ? `${String(detail.birthDay).padStart(2, "0")}/${String(detail.birthMonth).padStart(2, "0")}`
      : "—";

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="-ml-2"
            asChild
          >
            <Link href="/admin/clients">
              <ArrowLeft className="size-4" aria-hidden />
              {fr.common.back}
            </Link>
          </Button>
          <div>
            <p className="text-muted-foreground font-mono text-xs tabular-nums">
              {detail.customerNumber ?? "—"}
            </p>
            <h1 className="text-2xl font-semibold tracking-tight">
              {displayName(detail)}
            </h1>
            <p className="text-muted-foreground text-sm tabular-nums">
              {detail.phone}
            </p>
          </div>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title={fr.customers.colLastVisit}
          value={
            detail.lastVisitAt
              ? formatDate(detail.lastVisitAt)
              : fr.customers.neverVisited
          }
          description={fr.customers.visitCount.replace(
            "{n}",
            String(detail.visitCount),
          )}
        />
        <StatCard
          title={fr.customers.loyaltyTitle}
          value={detail.loyalty.balance}
          description={
            detail.loyalty.needed > 0
              ? fr.customers.loyaltyProgress
                  .replace("{current}", String(detail.loyalty.towardNext))
                  .replace("{needed}", String(detail.loyalty.needed))
              : fr.customers.loyaltyNoRule
          }
        />
        <StatCard
          title={fr.customers.vouchersTitle}
          value={detail.activeVoucherCount}
          description={fr.customers.colVouchers}
        />
        <StatCard
          title={fr.customers.createdAt}
          value={formatDate(detail.createdAt)}
        />
      </div>

      <section className="border-border space-y-3 rounded-xl border p-4">
        <h2 className="text-sm font-semibold">{fr.customers.identity}</h2>
        <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <dt className="text-muted-foreground text-xs">
              {fr.customers.phone}
            </dt>
            <dd className="tabular-nums text-sm">{detail.phone}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground text-xs">
              {fr.customers.birthday}
            </dt>
            <dd className="tabular-nums text-sm">{birthday}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground text-xs">
              {fr.customers.source}
            </dt>
            <dd className="text-sm">
              {fr.customers.sourceLabels[
                detail.source as keyof typeof fr.customers.sourceLabels
              ] ?? detail.source}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground text-xs">
              {fr.customers.loyaltyConsent}
            </dt>
            <dd className="text-sm">
              {detail.loyaltyConsent
                ? fr.customers.consentYes
                : fr.customers.consentNo}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground text-xs">
              {fr.customers.marketingConsent}
            </dt>
            <dd className="text-sm">
              {detail.marketingConsent
                ? fr.customers.consentYes
                : fr.customers.consentNo}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground text-xs">
              {fr.customers.colTags}
            </dt>
            <dd>
              {detail.tags.length === 0 ? (
                <span className="text-muted-foreground text-sm">—</span>
              ) : (
                <div className="flex flex-wrap gap-1">
                  {detail.tags.map((tag) => (
                    <Badge key={tag} variant="outline">
                      {tag}
                    </Badge>
                  ))}
                </div>
              )}
            </dd>
          </div>
        </dl>
      </section>

      <section className="border-border overflow-hidden rounded-xl border">
        <div className="border-border border-b px-4 py-3">
          <h2 className="text-sm font-semibold">
            {fr.customers.vouchersTitle}
          </h2>
        </div>
        {detail.vouchers.length === 0 ? (
          <EmptyState title={fr.customers.vouchersEmpty} />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{fr.customers.colVoucherCode}</TableHead>
                <TableHead>{fr.customers.colVoucherProduct}</TableHead>
                <TableHead>{fr.customers.colVoucherStatus}</TableHead>
                <TableHead className="text-right">
                  {fr.customers.colVoucherExpires}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {detail.vouchers.map((voucher) => (
                <TableRow key={voucher.id}>
                  <TableCell className="font-mono text-xs tabular-nums">
                    {voucher.displayCode}
                  </TableCell>
                  <TableCell>
                    <div className="space-y-0.5">
                      <p className="text-sm font-medium">
                        {voucher.productName}
                      </p>
                      <p className="text-muted-foreground text-xs">
                        {voucherKindLabel(voucher.kind)}
                      </p>
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline">
                      {voucherStatusLabel(voucher.effectiveStatus)}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right text-sm tabular-nums">
                    {voucher.expiresAt ? formatDate(voucher.expiresAt) : "—"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>

      <section className="border-border overflow-hidden rounded-xl border">
        <div className="border-border border-b px-4 py-3">
          <h2 className="text-sm font-semibold">{fr.customers.visitsTitle}</h2>
        </div>
        {detail.visits.length === 0 ? (
          <EmptyState title={fr.customers.visitsEmpty} />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{fr.customers.colVisitDate}</TableHead>
                <TableHead>{fr.customers.colVisitTicket}</TableHead>
                <TableHead className="hidden sm:table-cell">
                  {fr.customers.colVisitOutlet}
                </TableHead>
                <TableHead className="hidden sm:table-cell">
                  {fr.customers.colVisitCovers}
                </TableHead>
                <TableHead className="text-right">
                  {fr.customers.colVisitAmount}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {detail.visits.map((visit) => (
                <TableRow key={visit.orderId}>
                  <TableCell className="text-sm tabular-nums">
                    {formatDateTime(visit.visitedAt)}
                  </TableCell>
                  <TableCell className="font-mono text-xs tabular-nums">
                    {visit.fiscalNumber}
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">
                    {fr.customers.outlet[
                      visit.outlet as keyof typeof fr.customers.outlet
                    ] ?? visit.outlet}
                  </TableCell>
                  <TableCell className="hidden tabular-nums sm:table-cell">
                    {visit.covers}
                  </TableCell>
                  <TableCell className="text-right">
                    <MoneyDisplay amount={visit.totalTtc} size="sm" />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>

      {pending ? (
        <p className="text-muted-foreground text-xs" aria-live="polite">
          {fr.common.loading}
        </p>
      ) : null}
    </div>
  );
}
