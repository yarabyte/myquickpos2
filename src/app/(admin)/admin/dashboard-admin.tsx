"use client";

import dynamic from "next/dynamic";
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
import { StatCard } from "@/components/app/stat-card";
import { MoneyDisplay } from "@/components/app/money-display";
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

const DOUALA_TZ = "Africa/Douala";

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

type PeriodPreset = "today" | "7d" | "30d";

type DashboardStats = Awaited<ReturnType<typeof getDashboardStatsAction>>;

function ymdInDouala(date: Date): { y: number; m: number; d: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: DOUALA_TZ,
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(date);
  const get = (t: string) =>
    Number(parts.find((p) => p.type === t)?.value ?? "0");
  return { y: get("year"), m: get("month"), d: get("day") };
}

/** Midnight at given local date in Douala (UTC+1, no DST). */
function doualaMidnightUtc(y: number, m: number, d: number): Date {
  return new Date(Date.UTC(y, m - 1, d - 1, 23, 0, 0, 0));
}

function periodRange(preset: PeriodPreset): { from: string; to: string } {
  const { y, m, d } = ymdInDouala(new Date());
  const end = doualaMidnightUtc(y, m, d + 1);
  const startOffset = preset === "today" ? 0 : preset === "7d" ? 6 : 29;
  const startAnchor = new Date(Date.UTC(y, m - 1, d - startOffset));
  const sy = startAnchor.getUTCFullYear();
  const sm = startAnchor.getUTCMonth() + 1;
  const sd = startAnchor.getUTCDate();
  const start = doualaMidnightUtc(sy, sm, sd);
  return { from: start.toISOString(), to: end.toISOString() };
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
  const [preset, setPreset] = useState<PeriodPreset>("7d");
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [pending, startTransition] = useTransition();

  const range = useMemo(() => periodRange(preset), [preset]);

  const reload = useCallback(() => {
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
  }, [range.from, range.to]);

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
        <div
          className="bg-muted/50 inline-flex flex-wrap gap-1 rounded-lg p-1"
          role="group"
          aria-label={fr.dashboard.title}
        >
          {(
            [
              ["today", fr.dashboard.periodToday],
              ["7d", fr.dashboard.period7d],
              ["30d", fr.dashboard.period30d],
            ] as const
          ).map(([key, label]) => (
            <Button
              key={key}
              type="button"
              size="sm"
              variant={preset === key ? "default" : "ghost"}
              disabled={pending}
              className="h-8"
              onClick={() => setPreset(key)}
            >
              {label}
            </Button>
          ))}
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={pending}
          onClick={() => {
            startTransition(async () => {
              try {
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
              title={fr.dashboard.companiesOutstanding}
              value={formatMoney(stats.companies.outstanding)}
              {...(stats.companies.overdueCount > 0
                ? {
                    description: fr.dashboard.overdueCount.replace(
                      "{n}",
                      String(stats.companies.overdueCount),
                    ),
                  }
                : {})}
            />
          </>
        ) : null}
      </div>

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
