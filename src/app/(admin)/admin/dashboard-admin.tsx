"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useTransition,
} from "react";
import { toast } from "sonner";
import {
  exportDashboardCsvAction,
  getDashboardStatsAction,
} from "@/app/actions/stats";
import { MoneyDisplay } from "@/components/app/money-display";
import { StatCard } from "@/components/app/stat-card";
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
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import {
  customPeriodRange,
  presetPeriodRange,
} from "@/server/domain/dashboard-period";
import {
  DashboardPeriodFilter,
  type DashboardFilter,
} from "./dashboard-period-filter";

const PaymentMethodChart = dynamic(
  () =>
    import("./dashboard-charts").then((m) => ({
      default: m.PaymentMethodChart,
    })),
  { ssr: false, loading: () => <Skeleton className="h-[280px] w-full" /> },
);

const HourlyTrafficChart = dynamic(
  () =>
    import("./dashboard-charts").then((m) => ({
      default: m.HourlyTrafficChart,
    })),
  { ssr: false, loading: () => <Skeleton className="h-[280px] w-full" /> },
);

type DashboardStats = Awaited<ReturnType<typeof getDashboardStatsAction>>;

function filterRange(filter: DashboardFilter): { from: string; to: string } {
  const range =
    filter.kind === "preset"
      ? presetPeriodRange(filter.preset)
      : customPeriodRange(filter.from, filter.to);
  return { from: range.from.toISOString(), to: range.to.toISOString() };
}

const PAYMENT_LABELS: Record<string, string> = {
  CASH: fr.dashboard.paymentMethodLabels.CASH,
  CARD: fr.dashboard.paymentMethodLabels.CARD,
  ORANGE_MONEY: fr.dashboard.paymentMethodLabels.ORANGE_MONEY,
  MTN_MOMO: fr.dashboard.paymentMethodLabels.MTN_MOMO,
  VOUCHER: fr.dashboard.paymentMethodLabels.VOUCHER,
  LOYALTY: fr.dashboard.paymentMethodLabels.LOYALTY,
  COMPANY_ACCOUNT: fr.dashboard.paymentMethodLabels.COMPANY_ACCOUNT,
};

export function DashboardAdmin() {
  const [filter, setFilter] = useState<DashboardFilter>({
    kind: "preset",
    preset: "7d",
  });
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [pending, startTransition] = useTransition();

  const reload = useCallback(() => {
    const range = filterRange(filter);
    startTransition(async () => {
      try {
        const data = await getDashboardStatsAction({
          from: range.from,
          to: range.to,
        });
        setStats(data);
      } catch {
        toast.error(fr.common.error);
      }
    });
  }, [filter]);

  useEffect(() => {
    reload();
  }, [reload]);

  useEffect(() => {
    const id = window.setInterval(() => {
      reload();
    }, 20_000);
    function onVisible() {
      if (document.visibilityState === "visible") reload();
    }
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [reload]);

  const paymentChartData = useMemo(() => {
    if (!stats) return [];
    return stats.byPaymentMethod.map((row) => ({
      label: PAYMENT_LABELS[row.method] ?? row.method,
      amount: row.amount,
    }));
  }, [stats]);

  const hourlyChartData = useMemo(() => {
    if (!stats) return [];
    const byHour = new Map(stats.hourlyTraffic.map((h) => [h.hour, h.tickets]));
    return Array.from({ length: 24 }, (_, hour) => ({
      hour: `${hour}h`,
      tickets: byHour.get(hour) ?? 0,
    }));
  }, [stats]);

  const loading = pending && !stats;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <DashboardPeriodFilter
          filter={filter}
          disabled={pending}
          onChange={setFilter}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={pending}
          onClick={() => {
            startTransition(async () => {
              try {
                const range = filterRange(filter);
                const csv = await exportDashboardCsvAction({
                  from: range.from,
                  to: range.to,
                });
                const blob = new Blob([csv], {
                  type: "text/csv;charset=utf-8",
                });
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url;
                a.download = "dashboard.csv";
                a.click();
                URL.revokeObjectURL(url);
              } catch {
                toast.error(fr.common.error);
              }
            });
          }}
        >
          {fr.dashboard.exportCsv}
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {loading ? (
          <>
            <Skeleton className="h-28 rounded-xl" />
            <Skeleton className="h-28 rounded-xl" />
            <Skeleton className="h-28 rounded-xl" />
          </>
        ) : stats ? (
          <>
            <StatCard
              title={fr.dashboard.revenue}
              value={formatMoney(stats.revenue.current)}
              deltaPct={stats.revenue.deltaPct}
              description={fr.dashboard.revenueDelta}
            />
            <StatCard
              title={fr.dashboard.vouchersActive}
              value={stats.loyalty.vouchersActive}
            />
            <StatCard
              title={fr.dashboard.invoicesOverdue}
              value={formatMoney(stats.companies.overdueAmount)}
              {...(stats.companies.overdueAmount > 0
                ? { className: "border-destructive/30" }
                : {})}
              description={fr.dashboard.invoicesOverdueHint.replace(
                "{n}",
                String(stats.companies.overdueCount),
              )}
            />
          </>
        ) : null}
      </div>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-medium">
            {fr.dashboard.invoicesSection}
          </h2>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" asChild>
              <Link href="/admin/impayes">
                {fr.dashboard.invoicesViewAging}
              </Link>
            </Button>
            <Button type="button" variant="outline" size="sm" asChild>
              <Link href="/admin/factures">{fr.dashboard.invoicesViewAll}</Link>
            </Button>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {loading ? (
            <>
              <Skeleton className="h-28 rounded-xl" />
              <Skeleton className="h-28 rounded-xl" />
              <Skeleton className="h-28 rounded-xl" />
            </>
          ) : stats ? (
            <>
              <StatCard
                title={fr.dashboard.companiesOutstanding}
                value={formatMoney(stats.companies.outstanding)}
                description={fr.dashboard.invoicesOpenHint.replace(
                  "{n}",
                  String(stats.companies.openCount),
                )}
              />
              <StatCard
                title={fr.dashboard.invoicesPending}
                value={formatMoney(stats.companies.pendingAmount)}
                description={fr.dashboard.invoicesPendingHint.replace(
                  "{n}",
                  String(stats.companies.pendingCount),
                )}
              />
              <StatCard
                title={fr.dashboard.invoicesOverdue}
                value={formatMoney(stats.companies.overdueAmount)}
                {...(stats.companies.overdueAmount > 0
                  ? { className: "border-destructive/30" }
                  : {})}
                description={fr.dashboard.invoicesOverdueHint.replace(
                  "{n}",
                  String(stats.companies.overdueCount),
                )}
              />
            </>
          ) : null}
        </div>
        <div className="border-border bg-card rounded-xl border p-4 shadow-sm">
          <h3 className="mb-3 text-sm font-medium">
            {fr.dashboard.invoicesAging}
          </h3>
          {loading ? (
            <Skeleton className="h-20 w-full" />
          ) : stats ? (
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {(
                [
                  {
                    key: "current" as const,
                    label: fr.dashboard.invoicesAgingCurrent,
                    tone: "border-border bg-muted/30",
                  },
                  {
                    key: "0-30" as const,
                    label: fr.dashboard.invoicesAging0_30,
                    tone: "border-amber-500/25 bg-amber-500/5",
                  },
                  {
                    key: "31-60" as const,
                    label: fr.dashboard.invoicesAging31_60,
                    tone: "border-orange-500/25 bg-orange-500/5",
                  },
                  {
                    key: ">60" as const,
                    label: fr.dashboard.invoicesAgingOver60,
                    tone: "border-destructive/25 bg-destructive/5",
                  },
                ] as const
              ).map((bucket) => (
                <div
                  key={bucket.key}
                  className={cn("rounded-lg border px-3 py-2.5", bucket.tone)}
                >
                  <p className="text-muted-foreground text-xs">
                    {bucket.label}
                  </p>
                  <p className="mt-1 text-sm font-semibold tabular-nums">
                    {formatMoney(stats.companies.aging[bucket.key])}
                  </p>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="border-border bg-card space-y-3 rounded-xl border p-4 shadow-sm">
          <h2 className="text-sm font-medium">
            {fr.dashboard.paymentMethodsChart}
          </h2>
          {loading ? (
            <Skeleton className="h-[280px] w-full" />
          ) : stats && paymentChartData.length > 0 ? (
            <PaymentMethodChart data={paymentChartData} />
          ) : (
            <p className="text-muted-foreground py-12 text-center text-sm">
              {fr.common.empty}
            </p>
          )}
        </section>
        <section className="border-border bg-card space-y-3 rounded-xl border p-4 shadow-sm">
          <h2 className="text-sm font-medium">{fr.dashboard.hourlyTraffic}</h2>
          {loading ? (
            <Skeleton className="h-[280px] w-full" />
          ) : stats ? (
            <HourlyTrafficChart data={hourlyChartData} />
          ) : null}
        </section>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="border-border bg-card space-y-3 rounded-xl border p-4 shadow-sm">
          <h2 className="text-sm font-medium">{fr.dashboard.topProducts}</h2>
          {loading ? (
            <Skeleton className="h-48 w-full" />
          ) : stats && stats.topProducts.length > 0 ? (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{fr.dashboard.colProduct}</TableHead>
                    <TableHead className="text-right">
                      {fr.dashboard.colQty}
                    </TableHead>
                    <TableHead className="text-right">
                      {fr.dashboard.colAmount}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {stats.topProducts.map((row) => (
                    <TableRow key={row.productId}>
                      <TableCell>{row.name}</TableCell>
                      <TableCell className="tabular-nums text-right">
                        {row.qty}
                      </TableCell>
                      <TableCell className="text-right">
                        <MoneyDisplay amount={row.amount} size="sm" />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : (
            <p className="text-muted-foreground py-8 text-center text-sm">
              {fr.common.empty}
            </p>
          )}
        </section>
        <section className="border-border bg-card space-y-3 rounded-xl border p-4 shadow-sm">
          <h2 className="text-sm font-medium">{fr.dashboard.topWaiters}</h2>
          {loading ? (
            <Skeleton className="h-48 w-full" />
          ) : stats && stats.byWaiter.length > 0 ? (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{fr.dashboard.colWaiter}</TableHead>
                    <TableHead className="text-right">
                      {fr.dashboard.colTickets}
                    </TableHead>
                    <TableHead className="text-right">
                      {fr.dashboard.colAmount}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {stats.byWaiter.map((row) => (
                    <TableRow key={row.waiterId}>
                      <TableCell>{row.name}</TableCell>
                      <TableCell className="tabular-nums text-right">
                        {row.tickets}
                      </TableCell>
                      <TableCell className="text-right">
                        <MoneyDisplay amount={row.amount} size="sm" />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : (
            <p className="text-muted-foreground py-8 text-center text-sm">
              {fr.common.empty}
            </p>
          )}
        </section>
      </div>

      {pending && stats ? (
        <p className={cn("text-muted-foreground text-xs")}>
          {fr.common.loading}
        </p>
      ) : null}
    </div>
  );
}
