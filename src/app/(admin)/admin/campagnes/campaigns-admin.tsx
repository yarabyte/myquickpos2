"use client";

import {
  Megaphone,
  Pause,
  Play,
  Plus,
  Send,
  Users,
  XCircle,
} from "lucide-react";
import { useCallback, useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  cancelCampaignAction,
  createCampaignAction,
  estimateAudienceAction,
  getCampaignAction,
  launchCampaignAction,
  listCampaignsAction,
  pauseCampaignAction,
  resumeCampaignAction,
  sendCampaignTestAction,
} from "@/app/actions/campaigns";
import { useConfirm } from "@/components/app/confirm-dialog";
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
import { cn } from "@/lib/utils";

type CampaignRow = {
  id: string;
  name: string;
  status: string;
  recipientCount: number;
  body: string;
};

type CampaignDetail = CampaignRow & {
  messageStats: Record<string, number>;
};

function statusLabel(status: string): string {
  return (
    fr.campaigns.status[status as keyof typeof fr.campaigns.status] ?? status
  );
}

function statusBadgeClass(status: string): string {
  switch (status) {
    case "DRAFT":
      return "border-border bg-muted text-muted-foreground";
    case "SCHEDULED":
      return "border-sky-500/30 bg-sky-500/10 text-sky-800 dark:text-sky-400";
    case "RUNNING":
      return "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400";
    case "PAUSED":
      return "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-400";
    case "COMPLETED":
      return "border-primary/30 bg-primary/10 text-primary";
    case "CANCELLED":
      return "border-destructive/30 bg-destructive/10 text-destructive";
    default:
      return "";
  }
}

function msgStatLabel(key: string): string {
  return (
    fr.whatsapp.statusLabels[key as keyof typeof fr.whatsapp.statusLabels] ??
    key
  );
}

export function CampaignsAdmin() {
  const confirm = useConfirm();
  const [pending, startTransition] = useTransition();
  const [loaded, setLoaded] = useState(false);
  const [list, setList] = useState<CampaignRow[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selected, setSelected] = useState<CampaignDetail | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState("");
  const [body, setBody] = useState(
    "Bonjour {prenom}, une nouveauté vous attend !",
  );
  const [tags, setTags] = useState("");
  const [inactiveDays, setInactiveDays] = useState("");
  const [birthdayMonth, setBirthdayMonth] = useState("");
  const [estimate, setEstimate] = useState<{
    recipientCount: number;
    continuousMinutes: number;
    estimatedDays: number;
  } | null>(null);
  const [testPhone, setTestPhone] = useState("");

  const refresh = useCallback(() => {
    startTransition(async () => {
      try {
        const rows = await listCampaignsAction({});
        setList(rows as CampaignRow[]);
      } catch {
        toast.error(fr.common.error);
      } finally {
        setLoaded(true);
      }
    });
  }, []);

  const loadDetail = useCallback((id: string) => {
    setSelectedId(id);
    startTransition(async () => {
      try {
        const detail = await getCampaignAction({ id });
        setSelected(detail as CampaignDetail);
      } catch {
        toast.error(fr.common.error);
      }
    });
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  function segment() {
    const tagList = tags
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
    return {
      ...(tagList.length > 0 ? { tags: tagList } : {}),
      ...(inactiveDays
        ? { inactiveDays: Number.parseInt(inactiveDays, 10) }
        : {}),
      ...(birthdayMonth
        ? { birthdayMonth: Number.parseInt(birthdayMonth, 10) }
        : {}),
    };
  }

  const canLaunch =
    selected?.status === "DRAFT" || selected?.status === "SCHEDULED";
  const canPause = selected?.status === "RUNNING";
  const canResume = selected?.status === "PAUSED";
  const canCancel =
    selected &&
    selected.status !== "COMPLETED" &&
    selected.status !== "CANCELLED";

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-muted-foreground text-sm tabular-nums">
          {fr.campaigns.campaignCount.replace("{n}", String(list.length))}
        </p>
        <Button
          type="button"
          variant={showCreate ? "outline" : "default"}
          onClick={() => {
            setShowCreate((v) => !v);
          }}
        >
          <Plus className="size-4" aria-hidden />
          {showCreate ? fr.campaigns.hideCreate : fr.campaigns.showCreate}
        </Button>
      </div>

      {showCreate ? (
        <form
          className="border-border bg-muted/20 space-y-4 rounded-xl border p-4"
          onSubmit={(e) => {
            e.preventDefault();
            startTransition(async () => {
              try {
                const created = await createCampaignAction({
                  name: name.trim(),
                  body,
                  segment: segment(),
                });
                toast.success(fr.campaigns.created);
                setName("");
                setEstimate(null);
                setShowCreate(false);
                refresh();
                loadDetail(created.id);
              } catch {
                toast.error(fr.common.error);
              }
            });
          }}
        >
          <p className="text-sm font-medium">{fr.campaigns.createSection}</p>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-1.5 md:col-span-2">
              <Label htmlFor="camp-name">{fr.campaigns.name}</Label>
              <Input
                id="camp-name"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                }}
                required
              />
            </div>
            <div className="space-y-1.5 md:col-span-2">
              <Label htmlFor="camp-body">{fr.campaigns.body}</Label>
              <textarea
                id="camp-body"
                className="border-input bg-background min-h-28 w-full rounded-md border px-3 py-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                value={body}
                onChange={(e) => {
                  setBody(e.target.value);
                }}
                required
              />
              <p className="text-muted-foreground text-xs">
                {fr.campaigns.bodyHint}
              </p>
            </div>
          </div>
          <p className="text-muted-foreground text-xs font-medium">
            {fr.campaigns.segmentTitle}
          </p>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="camp-tags">{fr.campaigns.tags}</Label>
              <Input
                id="camp-tags"
                value={tags}
                onChange={(e) => {
                  setTags(e.target.value);
                }}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="camp-inactive">{fr.campaigns.inactiveDays}</Label>
              <Input
                id="camp-inactive"
                type="number"
                min={1}
                value={inactiveDays}
                onChange={(e) => {
                  setInactiveDays(e.target.value);
                }}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="camp-bday">{fr.campaigns.birthdayMonth}</Label>
              <Input
                id="camp-bday"
                type="number"
                min={1}
                max={12}
                value={birthdayMonth}
                onChange={(e) => {
                  setBirthdayMonth(e.target.value);
                }}
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => {
                startTransition(async () => {
                  try {
                    const res = await estimateAudienceAction({
                      segment: segment(),
                    });
                    setEstimate({
                      recipientCount: res.recipientCount,
                      continuousMinutes: res.estimate.continuousMinutes,
                      estimatedDays: res.estimate.estimatedDays,
                    });
                  } catch {
                    toast.error(fr.common.error);
                  }
                });
              }}
            >
              <Users className="size-4" aria-hidden />
              {fr.campaigns.estimate}
            </Button>
            <Button type="submit" disabled={pending || !name.trim()}>
              {fr.campaigns.create}
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setShowCreate(false);
              }}
            >
              {fr.common.cancel}
            </Button>
          </div>
          {estimate ? (
            <div className="grid gap-2 sm:grid-cols-3">
              <EstimateChip
                label={fr.campaigns.recipientCount}
                value={String(estimate.recipientCount)}
              />
              <EstimateChip
                label={fr.campaigns.continuousMinutes}
                value={String(estimate.continuousMinutes)}
              />
              <EstimateChip
                label={fr.campaigns.estimatedDays}
                value={String(estimate.estimatedDays)}
              />
            </div>
          ) : null}
        </form>
      ) : null}

      {!loaded ? (
        <div className="space-y-2">
          <Skeleton className="h-12 w-full rounded-lg" />
          <Skeleton className="h-12 w-full rounded-lg" />
          <Skeleton className="h-40 w-full rounded-xl" />
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-5">
          <div className="lg:col-span-2">
            {list.length === 0 ? (
              <div className="border-border flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-4 py-14 text-center">
                <Megaphone
                  className="text-muted-foreground size-8 opacity-60"
                  aria-hidden
                />
                <p className="text-sm font-medium">{fr.campaigns.empty}</p>
                <p className="text-muted-foreground max-w-sm text-sm">
                  {fr.campaigns.emptyHint}
                </p>
                <Button
                  type="button"
                  className="mt-2"
                  onClick={() => {
                    setShowCreate(true);
                  }}
                >
                  <Plus className="size-4" aria-hidden />
                  {fr.campaigns.showCreate}
                </Button>
              </div>
            ) : (
              <div className="border-border overflow-hidden rounded-xl border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{fr.campaigns.name}</TableHead>
                      <TableHead className="text-right">
                        {fr.campaigns.recipientsShort}
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {list.map((c) => (
                      <TableRow
                        key={c.id}
                        className={cn(
                          "cursor-pointer",
                          selectedId === c.id && "bg-muted/50",
                        )}
                        onClick={() => {
                          loadDetail(c.id);
                        }}
                      >
                        <TableCell>
                          <p className="font-medium">{c.name}</p>
                          <Badge
                            variant="outline"
                            className={cn("mt-1", statusBadgeClass(c.status))}
                          >
                            {statusLabel(c.status)}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {c.recipientCount}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </div>

          <div className="lg:col-span-3">
            {!selected ? (
              <div className="border-border text-muted-foreground flex min-h-48 items-center justify-center rounded-xl border border-dashed px-4 py-10 text-center text-sm">
                {fr.campaigns.selectHint}
              </div>
            ) : (
              <section className="border-border space-y-4 rounded-xl border p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-semibold tracking-tight">
                      {selected.name}
                    </h2>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <Badge
                        variant="outline"
                        className={statusBadgeClass(selected.status)}
                      >
                        {statusLabel(selected.status)}
                      </Badge>
                      <span className="text-muted-foreground text-sm tabular-nums">
                        {selected.recipientCount} {fr.campaigns.recipientsShort}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="bg-muted/30 rounded-lg p-3">
                  <p className="text-muted-foreground mb-1 text-xs font-medium">
                    {fr.campaigns.body}
                  </p>
                  <p className="text-sm whitespace-pre-wrap">{selected.body}</p>
                </div>

                <div>
                  <p className="mb-2 text-sm font-medium">
                    {fr.campaigns.messageStats}
                  </p>
                  {Object.keys(selected.messageStats).length === 0 ? (
                    <p className="text-muted-foreground text-sm">
                      {fr.common.empty}
                    </p>
                  ) : (
                    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {Object.entries(selected.messageStats).map(([k, v]) => (
                        <div
                          key={k}
                          className="border-border rounded-lg border px-3 py-2"
                        >
                          <p className="text-muted-foreground text-xs">
                            {msgStatLabel(k)}
                          </p>
                          <p className="text-lg font-semibold tabular-nums">
                            {v}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  {canLaunch ? (
                    <Button
                      type="button"
                      disabled={pending}
                      onClick={() => {
                        void (async () => {
                          const ok = await confirm({
                            title: fr.campaigns.launchConfirmTitle,
                            description: fr.campaigns.launchConfirmDescription,
                            confirmLabel: fr.campaigns.launch,
                            tone: "warning",
                          });
                          if (!ok || !selected) return;
                          startTransition(async () => {
                            try {
                              const detail = await launchCampaignAction({
                                id: selected.id,
                                confirmed: true,
                              });
                              setSelected(detail as CampaignDetail);
                              toast.success(fr.campaigns.launched);
                              refresh();
                            } catch {
                              toast.error(fr.common.error);
                            }
                          });
                        })();
                      }}
                    >
                      <Send className="size-3.5" aria-hidden />
                      {fr.campaigns.launch}
                    </Button>
                  ) : null}
                  {canPause ? (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={pending}
                      onClick={() => {
                        startTransition(async () => {
                          try {
                            const detail = await pauseCampaignAction({
                              id: selected.id,
                            });
                            setSelected(detail as CampaignDetail);
                            toast.success(fr.campaigns.paused);
                            refresh();
                          } catch {
                            toast.error(fr.common.error);
                          }
                        });
                      }}
                    >
                      <Pause className="size-3.5" aria-hidden />
                      {fr.campaigns.pause}
                    </Button>
                  ) : null}
                  {canResume ? (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={pending}
                      onClick={() => {
                        startTransition(async () => {
                          try {
                            const detail = await resumeCampaignAction({
                              id: selected.id,
                            });
                            setSelected(detail as CampaignDetail);
                            toast.success(fr.campaigns.resumed);
                            refresh();
                          } catch {
                            toast.error(fr.common.error);
                          }
                        });
                      }}
                    >
                      <Play className="size-3.5" aria-hidden />
                      {fr.campaigns.resume}
                    </Button>
                  ) : null}
                  {canCancel ? (
                    <Button
                      type="button"
                      variant="destructive"
                      disabled={pending}
                      onClick={() => {
                        void (async () => {
                          const ok = await confirm({
                            title: fr.campaigns.cancelConfirmTitle,
                            description: fr.campaigns.cancelConfirmDescription,
                            confirmLabel: fr.campaigns.cancel,
                            tone: "danger",
                          });
                          if (!ok || !selected) return;
                          startTransition(async () => {
                            try {
                              const detail = await cancelCampaignAction({
                                id: selected.id,
                              });
                              setSelected(detail as CampaignDetail);
                              toast.success(fr.campaigns.cancelled);
                              refresh();
                            } catch {
                              toast.error(fr.common.error);
                            }
                          });
                        })();
                      }}
                    >
                      <XCircle className="size-3.5" aria-hidden />
                      {fr.campaigns.cancel}
                    </Button>
                  ) : null}
                </div>

                <div className="border-border flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-end">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <Label htmlFor="test-phone">{fr.campaigns.testPhone}</Label>
                    <Input
                      id="test-phone"
                      placeholder="+237 6XX XX XX XX"
                      value={testPhone}
                      onChange={(e) => {
                        setTestPhone(e.target.value);
                      }}
                    />
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={pending || !testPhone.trim()}
                    onClick={() => {
                      startTransition(async () => {
                        try {
                          await sendCampaignTestAction({
                            campaignId: selected.id,
                            phone: testPhone,
                          });
                          toast.success(fr.campaigns.testSent);
                        } catch {
                          toast.error(fr.common.error);
                        }
                      });
                    }}
                  >
                    {fr.campaigns.testSend}
                  </Button>
                </div>
              </section>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function EstimateChip({ label, value }: { label: string; value: string }) {
  return (
    <div className="border-border rounded-lg border bg-background px-3 py-2">
      <p className="text-muted-foreground text-xs">{label}</p>
      <p className="font-semibold tabular-nums">{value}</p>
    </div>
  );
}
