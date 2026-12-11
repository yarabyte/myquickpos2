"use client";

import {
  AlertTriangle,
  Inbox,
  MessageCircle,
  Pause,
  Play,
  RefreshCw,
  Send,
  Wifi,
  WifiOff,
} from "lucide-react";
import { useCallback, useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  getWhatsAppDashboardAction,
  pauseWhatsAppQueueAction,
  resumeWhatsAppQueueAction,
  updateWhatsAppRateAction,
} from "@/app/actions/whatsapp-admin";
import { useConfirm } from "@/components/app/confirm-dialog";
import { WasenderSessionPanel } from "@/components/app/wasender-session-panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { maskPhoneDisplay } from "@/lib/phone";
import { cn } from "@/lib/utils";

type Dashboard = Awaited<ReturnType<typeof getWhatsAppDashboardAction>>;
type MsgStatus = Dashboard["recent"][number]["status"];

const dateTimeFmt = new Intl.DateTimeFormat("fr-FR", {
  timeZone: "Africa/Douala",
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

function formatWhen(v: Date | string | null | undefined) {
  if (!v) return "—";
  const d = typeof v === "string" ? new Date(v) : v;
  if (Number.isNaN(d.getTime())) return "—";
  return dateTimeFmt.format(d);
}

function statusLabel(status: MsgStatus): string {
  return (
    fr.whatsapp.statusLabels[status as keyof typeof fr.whatsapp.statusLabels] ??
    status
  );
}

function statusBadgeClass(status: MsgStatus): string {
  switch (status) {
    case "QUEUED":
      return "border-border bg-muted text-muted-foreground";
    case "SENDING":
      return "border-sky-500/30 bg-sky-500/10 text-sky-800 dark:text-sky-400";
    case "SENT":
    case "DELIVERED":
      return "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400";
    case "READ":
      return "border-primary/30 bg-primary/10 text-primary";
    case "FAILED":
      return "border-destructive/30 bg-destructive/10 text-destructive";
    case "CANCELLED":
      return "border-border bg-muted text-muted-foreground";
    default:
      return "";
  }
}

export function WhatsAppAdmin() {
  const confirm = useConfirm();
  const [data, setData] = useState<Dashboard | null>(null);
  const [pending, startTransition] = useTransition();
  const [rate, setRate] = useState(20);
  const [dailyCap, setDailyCap] = useState(2000);
  const [campaignStart, setCampaignStart] = useState(8);
  const [campaignEnd, setCampaignEnd] = useState(20);

  const applyDashboard = useCallback((res: Dashboard) => {
    setData(res);
    setRate(res.state.ratePerMinute);
    setDailyCap(res.state.dailyCap);
    setCampaignStart(res.state.campaignStartHour);
    setCampaignEnd(res.state.campaignEndHour);
  }, []);

  const reload = useCallback(() => {
    startTransition(async () => {
      try {
        const res = await getWhatsAppDashboardAction({});
        applyDashboard(res);
      } catch {
        toast.error(fr.common.error);
      }
    });
  }, [applyDashboard]);

  useEffect(() => {
    reload();
    const id = window.setInterval(() => {
      void (async () => {
        try {
          const res = await getWhatsAppDashboardAction({});
          applyDashboard(res);
        } catch {
          /* polling silencieux */
        }
      })();
    }, 10_000);
    return () => {
      window.clearInterval(id);
    };
  }, [reload, applyDashboard]);

  if (!data) {
    return (
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Skeleton className="h-24 rounded-xl" />
          <Skeleton className="h-24 rounded-xl" />
          <Skeleton className="h-24 rounded-xl" />
          <Skeleton className="h-24 rounded-xl" />
        </div>
        <Skeleton className="h-40 w-full rounded-xl" />
        <Skeleton className="h-56 w-full rounded-xl" />
      </div>
    );
  }

  const sessionOk = data.state.sessionConnected;

  const sessionView = data.session ?? {
    configured: false,
    credentialSource: "none" as const,
    phone: null,
    status: null,
    providerSessionId: null,
    lastQrAt: null,
    qrDataUrl: null,
  };

  return (
    <div className="space-y-6">
      {data.state.paused ? (
        <div
          className="border-destructive/40 bg-destructive/10 text-destructive flex items-start gap-3 rounded-xl border px-4 py-3 text-sm"
          role="status"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <div>
            <p className="font-medium">{fr.client.queuePaused}</p>
            {data.state.pausedReason ? (
              <p className="mt-0.5 opacity-90">{data.state.pausedReason}</p>
            ) : null}
          </div>
        </div>
      ) : null}

      <WasenderSessionPanel initial={sessionView} />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label={fr.whatsapp.queued}
          value={String(data.counts.queued)}
          icon={Inbox}
          tone={data.counts.queued > 0 ? "amber" : "default"}
        />
        <StatCard
          label={fr.whatsapp.failed}
          value={String(data.counts.failed)}
          icon={AlertTriangle}
          tone={data.counts.failed > 0 ? "danger" : "default"}
        />
        <StatCard
          label={fr.whatsapp.sentToday}
          value={String(data.counts.sentToday)}
          icon={Send}
          tone="success"
        />
        <StatCard
          label={fr.whatsapp.session}
          value={sessionOk ? fr.whatsapp.connected : fr.whatsapp.disconnected}
          icon={sessionOk ? Wifi : WifiOff}
          tone={sessionOk ? "success" : "danger"}
        />
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-muted-foreground text-xs">
          {fr.whatsapp.autoRefresh}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={pending}
            onClick={() => {
              reload();
            }}
          >
            <RefreshCw className="size-3.5" aria-hidden />
            {fr.whatsapp.refresh}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={pending || data.state.paused}
            onClick={() => {
              void (async () => {
                const ok = await confirm({
                  title: fr.whatsapp.pauseConfirmTitle,
                  description: fr.whatsapp.pauseConfirmDescription,
                  confirmLabel: fr.whatsapp.pause,
                  tone: "warning",
                });
                if (!ok) return;
                startTransition(async () => {
                  try {
                    await pauseWhatsAppQueueAction({ reason: "MANUAL" });
                    toast.success(fr.whatsapp.pauseSuccess);
                    reload();
                  } catch {
                    toast.error(fr.common.error);
                  }
                });
              })();
            }}
          >
            <Pause className="size-3.5" aria-hidden />
            {fr.whatsapp.pause}
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={pending || !data.state.paused}
            onClick={() => {
              startTransition(async () => {
                try {
                  await resumeWhatsAppQueueAction({});
                  toast.success(fr.whatsapp.resumeSuccess);
                  reload();
                } catch {
                  toast.error(fr.common.error);
                }
              });
            }}
          >
            <Play className="size-3.5" aria-hidden />
            {fr.whatsapp.resume}
          </Button>
        </div>
      </div>

      <form
        className="border-border bg-muted/20 space-y-4 rounded-xl border p-4"
        onSubmit={(e) => {
          e.preventDefault();
          startTransition(async () => {
            try {
              await updateWhatsAppRateAction({
                ratePerMinute: rate,
                dailyCap,
                campaignStartHour: campaignStart,
                campaignEndHour: campaignEnd,
              });
              toast.success(fr.whatsapp.settingsSaved);
              reload();
            } catch {
              toast.error(fr.common.error);
            }
          });
        }}
      >
        <div className="flex items-center gap-2">
          <MessageCircle className="text-muted-foreground size-4" aria-hidden />
          <h2 className="text-sm font-semibold">{fr.whatsapp.settingsTitle}</h2>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5">
            <Label htmlFor="wa-rate">{fr.whatsapp.rate}</Label>
            <Input
              id="wa-rate"
              type="number"
              min={1}
              max={60}
              value={rate}
              onChange={(e) => {
                setRate(Number(e.target.value));
              }}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="wa-cap">{fr.whatsapp.dailyCap}</Label>
            <Input
              id="wa-cap"
              type="number"
              min={1}
              value={dailyCap}
              onChange={(e) => {
                setDailyCap(Number(e.target.value));
              }}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="wa-start">{fr.whatsapp.campaignStart}</Label>
            <Input
              id="wa-start"
              type="number"
              min={0}
              max={23}
              value={campaignStart}
              onChange={(e) => {
                setCampaignStart(Number(e.target.value));
              }}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="wa-end">{fr.whatsapp.campaignEnd}</Label>
            <Input
              id="wa-end"
              type="number"
              min={1}
              max={24}
              value={campaignEnd}
              onChange={(e) => {
                setCampaignEnd(Number(e.target.value));
              }}
            />
          </div>
        </div>
        <div className="flex justify-end">
          <Button type="submit" disabled={pending}>
            {fr.common.save}
          </Button>
        </div>
      </form>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold">{fr.whatsapp.queue}</h2>
        {data.recent.length === 0 ? (
          <div className="border-border flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-4 py-14 text-center">
            <Inbox
              className="text-muted-foreground size-8 opacity-60"
              aria-hidden
            />
            <p className="text-sm font-medium">{fr.whatsapp.queueEmpty}</p>
            <p className="text-muted-foreground max-w-sm text-sm">
              {fr.whatsapp.queueEmptyHint}
            </p>
          </div>
        ) : (
          <div className="border-border overflow-hidden rounded-xl border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{fr.whatsapp.colTo}</TableHead>
                  <TableHead>{fr.whatsapp.colStatus}</TableHead>
                  <TableHead className="hidden sm:table-cell">
                    {fr.whatsapp.colTemplate}
                  </TableHead>
                  <TableHead className="hidden md:table-cell">
                    {fr.whatsapp.colPriority}
                  </TableHead>
                  <TableHead className="hidden md:table-cell">
                    {fr.whatsapp.colAttempts}
                  </TableHead>
                  <TableHead className="hidden lg:table-cell">
                    {fr.whatsapp.colCreated}
                  </TableHead>
                  <TableHead>{fr.whatsapp.colError}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.recent.map((m) => (
                  <TableRow key={m.id}>
                    <TableCell className="font-mono text-xs tabular-nums">
                      {maskPhoneDisplay(m.to)}
                      <p className="text-muted-foreground mt-0.5 font-sans text-xs sm:hidden">
                        {m.templateKey ?? "—"} · p{m.priority}
                      </p>
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant="outline"
                        className={statusBadgeClass(m.status)}
                      >
                        {statusLabel(m.status)}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-muted-foreground hidden text-xs sm:table-cell">
                      {m.templateKey ?? "—"}
                    </TableCell>
                    <TableCell className="hidden tabular-nums md:table-cell">
                      {m.priority}
                    </TableCell>
                    <TableCell className="hidden tabular-nums md:table-cell">
                      {m.attempts}
                    </TableCell>
                    <TableCell className="text-muted-foreground hidden tabular-nums text-xs lg:table-cell">
                      {formatWhen(m.createdAt)}
                    </TableCell>
                    <TableCell className="text-muted-foreground max-w-[12rem] truncate text-xs">
                      {m.error ?? "—"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>
    </div>
  );
}

function StatCard({
  label,
  value,
  icon: Icon,
  tone = "default",
}: {
  label: string;
  value: string;
  icon: typeof Inbox;
  tone?: "default" | "success" | "danger" | "amber";
}) {
  return (
    <div
      className={cn(
        "rounded-xl border p-4",
        tone === "success" && "border-emerald-500/25 bg-emerald-500/5",
        tone === "danger" && "border-destructive/25 bg-destructive/5",
        tone === "amber" && "border-amber-500/25 bg-amber-500/5",
        tone === "default" && "border-border bg-card",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-muted-foreground text-xs font-medium">{label}</p>
        <Icon className="text-muted-foreground size-4 shrink-0" aria-hidden />
      </div>
      <p className="mt-2 text-xl font-semibold tracking-tight tabular-nums">
        {value}
      </p>
    </div>
  );
}
