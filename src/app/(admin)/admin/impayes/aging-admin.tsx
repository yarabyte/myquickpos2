"use client";

import Link from "next/link";
import { Download, RefreshCw, Wallet } from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useTransition,
} from "react";
import { toast } from "sonner";
import {
  exportAgingCsvAction,
  getAgingReportAction,
} from "@/app/actions/invoices";
import { MoneyDisplay } from "@/components/app/money-display";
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
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";

type Report = Awaited<ReturnType<typeof getAgingReportAction>>;
type Bucket = keyof Report["totalsByBucket"];

const dateFmt = new Intl.DateTimeFormat("fr-FR", {
  timeZone: "Africa/Douala",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

function dateLabel(v: Date | string) {
  const d = typeof v === "string" ? new Date(v) : v;
  if (Number.isNaN(d.getTime())) return "—";
  return dateFmt.format(d);
}

const BUCKETS: Array<{
  key: Bucket;
  label: string;
  tone: string;
}> = [
  {
    key: "current",
    label: fr.invoices.agingCurrent,
    tone: "border-border bg-muted/30",
  },
  {
    key: "0-30",
    label: fr.invoices.aging0_30,
    tone: "border-amber-500/25 bg-amber-500/5",
  },
  {
    key: "31-60",
    label: fr.invoices.aging31_60,
    tone: "border-orange-500/25 bg-orange-500/5",
  },
  {
    key: ">60",
    label: fr.invoices.agingOver60,
    tone: "border-destructive/25 bg-destructive/5",
  },
];

function bucketBadgeClass(bucket: Bucket): string {
  switch (bucket) {
    case "current":
      return "border-border bg-muted text-muted-foreground";
    case "0-30":
      return "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-400";
    case "31-60":
      return "border-orange-500/30 bg-orange-500/10 text-orange-800 dark:text-orange-400";
    case ">60":
      return "border-destructive/30 bg-destructive/10 text-destructive";
    default:
      return "";
  }
}

function bucketLabel(bucket: Bucket): string {
  return BUCKETS.find((b) => b.key === bucket)?.label ?? bucket;
}

export function AgingAdmin() {
  const [report, setReport] = useState<Report | null>(null);
  const [pending, startTransition] = useTransition();

  const reload = useCallback(() => {
    startTransition(async () => {
      try {
        const data = await getAgingReportAction({});
        setReport(data);
      } catch {
        toast.error(fr.common.error);
      }
    });
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  const total = useMemo(() => {
    if (!report) return 0;
    return (
      report.totalsByBucket.current +
      report.totalsByBucket["0-30"] +
      report.totalsByBucket["31-60"] +
      report.totalsByBucket[">60"]
    );
  }, [report]);

  if (!report) {
    return (
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Skeleton className="h-24 rounded-xl" />
          <Skeleton className="h-24 rounded-xl" />
          <Skeleton className="h-24 rounded-xl" />
          <Skeleton className="h-24 rounded-xl" />
        </div>
        <Skeleton className="h-48 w-full rounded-xl" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm">
          <span className="text-muted-foreground">
            {fr.invoices.agingTotal}{" "}
          </span>
          <span className="font-semibold tabular-nums">
            {formatMoney(total)}
          </span>
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={pending}
            onClick={reload}
          >
            <RefreshCw className="size-3.5" aria-hidden />
            {fr.common.retry}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={pending || report.entries.length === 0}
            onClick={() => {
              startTransition(async () => {
                try {
                  const res = await exportAgingCsvAction({});
                  const blob = new Blob([res.csv], {
                    type: "text/csv;charset=utf-8",
                  });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = "impayes.csv";
                  a.click();
                  URL.revokeObjectURL(url);
                } catch {
                  toast.error(fr.common.error);
                }
              });
            }}
          >
            <Download className="size-3.5" aria-hidden />
            {fr.invoices.exportCsv}
          </Button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {BUCKETS.map((b) => (
          <div key={b.key} className={cn("rounded-xl border p-4", b.tone)}>
            <p className="text-muted-foreground text-xs font-medium">
              {b.label}
            </p>
            <p className="mt-1 text-xl font-semibold tabular-nums tracking-tight">
              {formatMoney(report.totalsByBucket[b.key] ?? 0)}
            </p>
            <p className="text-muted-foreground mt-1 text-xs tabular-nums">
              {report.entries.filter((e) => e.bucket === b.key).length}{" "}
              facture(s)
            </p>
          </div>
        ))}
      </div>

      {report.entries.length === 0 ? (
        <div className="border-border flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-4 py-14 text-center">
          <Wallet
            className="text-muted-foreground size-8 opacity-60"
            aria-hidden
          />
          <p className="text-sm font-medium">{fr.invoices.agingEmpty}</p>
          <p className="text-muted-foreground max-w-sm text-sm">
            {fr.invoices.agingEmptyHint}
          </p>
          <Button type="button" variant="outline" className="mt-2" asChild>
            <Link href="/admin/factures">{fr.invoices.openInvoices}</Link>
          </Button>
        </div>
      ) : (
        <div className="border-border overflow-hidden rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{fr.invoices.number}</TableHead>
                <TableHead>{fr.invoices.company}</TableHead>
                <TableHead className="hidden sm:table-cell">
                  {fr.invoices.dueDate}
                </TableHead>
                <TableHead className="hidden md:table-cell">
                  {fr.invoices.bucket}
                </TableHead>
                <TableHead className="text-right">
                  {fr.invoices.balance}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {report.entries.map((e) => (
                <TableRow key={e.invoiceId}>
                  <TableCell className="font-medium tabular-nums">
                    {e.invoiceNumber}
                    <p className="text-muted-foreground mt-0.5 text-xs sm:hidden">
                      {dateLabel(e.dueDate)} · {bucketLabel(e.bucket)}
                    </p>
                  </TableCell>
                  <TableCell>
                    <Link
                      href={`/admin/entreprises/${e.companyId}`}
                      className="hover:underline"
                    >
                      {e.companyName}
                    </Link>
                  </TableCell>
                  <TableCell className="text-muted-foreground hidden tabular-nums sm:table-cell">
                    {dateLabel(e.dueDate)}
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    <Badge
                      variant="outline"
                      className={bucketBadgeClass(e.bucket)}
                    >
                      {bucketLabel(e.bucket)}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <MoneyDisplay amount={e.balance} size="sm" />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
