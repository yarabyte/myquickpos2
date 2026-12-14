"use client";

import Link from "next/link";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Plus,
  Users,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useTransition,
} from "react";
import { toast } from "sonner";
import {
  addContactAction,
  createCompanyAction,
  listCompaniesAction,
} from "@/app/actions/companies";
import {
  cancelReservationAction,
  convertReservationToOrderAction,
  createReservationAction,
  listReservationsAction,
} from "@/app/actions/reservations";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { fr } from "@/i18n/fr";
import { cn } from "@/lib/utils";

type ReservationRow = Awaited<
  ReturnType<typeof listReservationsAction>
>[number];

const SLOT_PRESETS = ["12:00", "12:30", "13:00", "19:00", "19:30", "20:00"];

function todayIsoDouala(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Douala",
  }).format(new Date());
}

function shiftIsoDate(ymd: string, deltaDays: number): string {
  const y = Number(ymd.slice(0, 4));
  const m = Number(ymd.slice(5, 7));
  const d = Number(ymd.slice(8, 10));
  const utc = Date.UTC(y, m - 1, d + deltaDays);
  return new Date(utc).toISOString().slice(0, 10);
}

function dayRangeDouala(ymd: string): { from: Date; to: Date } {
  return {
    from: new Date(`${ymd}T00:00:00+01:00`),
    to: new Date(`${ymd}T23:59:59.999+01:00`),
  };
}

function formatDayLabel(ymd: string): string {
  const y = Number(ymd.slice(0, 4));
  const m = Number(ymd.slice(5, 7));
  const d = Number(ymd.slice(8, 10));
  const date = new Date(Date.UTC(y, m - 1, d, 12));
  return new Intl.DateTimeFormat("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

function statusLabel(status: string): string {
  switch (status) {
    case "TENTATIVE":
      return fr.reservations.statusTentative;
    case "CONFIRMED":
      return fr.reservations.statusConfirmed;
    case "SEATED":
      return fr.reservations.statusSeated;
    case "CANCELLED":
      return fr.reservations.statusCancelled;
    case "NO_SHOW":
      return fr.reservations.statusNoShow;
    default:
      return status;
  }
}

function statusVariant(
  status: string,
): "default" | "secondary" | "outline" | "destructive" {
  switch (status) {
    case "SEATED":
      return "default";
    case "CONFIRMED":
      return "secondary";
    case "TENTATIVE":
      return "outline";
    case "CANCELLED":
    case "NO_SHOW":
      return "destructive";
    default:
      return "outline";
  }
}

export function ReservationsAdmin({ staffUserId }: { staffUserId: string }) {
  const [date, setDate] = useState(todayIsoDouala);
  const [rows, setRows] = useState<ReservationRow[]>([]);
  const [companies, setCompanies] = useState<
    Array<{ id: string; legalName: string }>
  >([]);
  const [loaded, setLoaded] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [companyMode, setCompanyMode] = useState<"existing" | "new">(
    "existing",
  );
  const [pending, startTransition] = useTransition();
  const [form, setForm] = useState({
    companyId: "",
    slot: "12:00",
    covers: "4",
    notes: "",
  });
  const [newCompany, setNewCompany] = useState({
    legalName: "",
    niu: "",
    contactName: "",
    contactPhone: "",
  });

  const isToday = date === todayIsoDouala();
  const totalCovers = useMemo(
    () => rows.reduce((n, r) => n + r.covers, 0),
    [rows],
  );

  const reload = useCallback(() => {
    const { from, to } = dayRangeDouala(date);
    startTransition(async () => {
      try {
        const list = await listReservationsAction({ from, to });
        setRows(
          list
            .filter((r) => r.status !== "CANCELLED")
            .sort((a, b) => a.slot.localeCompare(b.slot, "fr")),
        );
      } catch {
        toast.error(fr.common.error);
      } finally {
        setLoaded(true);
      }
    });
  }, [date]);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      setLoaded(false);
      reload();
    });
    return () => {
      cancelled = true;
    };
  }, [reload]);

  useEffect(() => {
    startTransition(async () => {
      try {
        const list = await listCompaniesAction({});
        setCompanies(
          list.items.map((c) => ({ id: c.id, legalName: c.legalName })),
        );
        const first = list.items[0];
        if (first) {
          setForm((s) => (s.companyId ? s : { ...s, companyId: first.id }));
          setCompanyMode("existing");
        } else {
          setCompanyMode("new");
        }
      } catch {
        /* ignore */
      }
    });
  }, []);

  function createReservation() {
    startTransition(async () => {
      try {
        let companyId = form.companyId;

        if (companyMode === "new") {
          const legalName = newCompany.legalName.trim();
          if (!legalName) {
            toast.error(fr.companies.legalName);
            return;
          }
          const created = await createCompanyAction({
            legalName,
            ...(newCompany.niu.trim() ? { niu: newCompany.niu.trim() } : {}),
          });
          companyId = created.id;
          if (newCompany.contactName.trim() && newCompany.contactPhone.trim()) {
            await addContactAction({
              companyId,
              name: newCompany.contactName.trim(),
              phone: newCompany.contactPhone.trim(),
              isPrimary: true,
            });
          }
          setCompanies((prev) => [
            ...prev,
            { id: created.id, legalName: created.legalName },
          ]);
          setForm((s) => ({ ...s, companyId }));
          setCompanyMode("existing");
          setNewCompany({
            legalName: "",
            niu: "",
            contactName: "",
            contactPhone: "",
          });
          toast.success(fr.reservations.companyCreated);
        }

        if (!companyId) {
          toast.error(fr.reservations.noCompanies);
          return;
        }

        await createReservationAction({
          companyId,
          date: new Date(`${date}T12:00:00+01:00`),
          slot: form.slot,
          covers: Number.parseInt(form.covers, 10) || 1,
          ...(form.notes.trim() ? { notes: form.notes.trim() } : {}),
          status: "CONFIRMED",
        });
        toast.success(fr.common.save);
        setForm((s) => ({ ...s, notes: "" }));
        setShowCreate(false);
        reload();
      } catch {
        toast.error(fr.common.error);
      }
    });
  }

  return (
    <div className="space-y-4">
      <div className="border-border bg-card flex flex-col gap-3 rounded-xl border p-3 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-4">
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label={fr.reservations.prevDay}
            onClick={() => {
              setDate((d) => shiftIsoDate(d, -1));
            }}
          >
            <ChevronLeft className="size-4" />
          </Button>
          <div className="min-w-0 flex-1 text-center sm:px-2">
            <p className="truncate text-sm font-semibold capitalize">
              {formatDayLabel(date)}
            </p>
            <p className="text-muted-foreground text-xs tabular-nums">
              {fr.reservations.count.replace("{n}", String(rows.length))}
              {rows.length > 0
                ? ` · ${fr.reservations.coversShort.replace("{n}", String(totalCovers))}`
                : ""}
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label={fr.reservations.nextDay}
            onClick={() => {
              setDate((d) => shiftIsoDate(d, 1));
            }}
          >
            <ChevronRight className="size-4" />
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Input
            type="date"
            className="w-auto"
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
            }}
            aria-label={fr.reservations.date}
          />
          {!isToday ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setDate(todayIsoDouala());
              }}
            >
              {fr.reservations.today}
            </Button>
          ) : null}
          <Button
            type="button"
            variant={showCreate ? "outline" : "default"}
            size="sm"
            onClick={() => {
              setShowCreate((v) => !v);
            }}
          >
            <Plus className="size-4" aria-hidden />
            {showCreate
              ? fr.reservations.hideCreate
              : fr.reservations.showCreate}
          </Button>
        </div>
      </div>

      {showCreate ? (
        <form
          className="border-border bg-muted/20 grid gap-3 rounded-xl border p-4 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            createReservation();
          }}
        >
          <p className="text-muted-foreground text-sm font-medium sm:col-span-2">
            {fr.reservations.create}
          </p>
          <div className="space-y-3 sm:col-span-2">
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant={companyMode === "existing" ? "default" : "outline"}
                disabled={companies.length === 0}
                onClick={() => {
                  setCompanyMode("existing");
                }}
              >
                {fr.reservations.existingCompany}
              </Button>
              <Button
                type="button"
                size="sm"
                variant={companyMode === "new" ? "default" : "outline"}
                onClick={() => {
                  setCompanyMode("new");
                }}
              >
                <Plus className="size-3.5" aria-hidden />
                {fr.reservations.newCompany}
              </Button>
            </div>

            {companyMode === "existing" ? (
              <div className="space-y-1.5">
                <Label htmlFor="res-company">{fr.reservations.company}</Label>
                {companies.length === 0 ? (
                  <p className="text-muted-foreground text-sm">
                    {fr.reservations.noCompanies}
                  </p>
                ) : (
                  <select
                    id="res-company"
                    className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"
                    value={form.companyId}
                    onChange={(e) => {
                      setForm((s) => ({ ...s, companyId: e.target.value }));
                    }}
                    required
                  >
                    {companies.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.legalName}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="new-legalName">
                    {fr.companies.legalName}
                  </Label>
                  <Input
                    id="new-legalName"
                    required
                    value={newCompany.legalName}
                    onChange={(e) => {
                      setNewCompany((s) => ({
                        ...s,
                        legalName: e.target.value,
                      }));
                    }}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="new-niu">{fr.companies.niu}</Label>
                  <Input
                    id="new-niu"
                    value={newCompany.niu}
                    onChange={(e) => {
                      setNewCompany((s) => ({ ...s, niu: e.target.value }));
                    }}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="new-contactName">
                    {fr.companies.contactName}
                  </Label>
                  <Input
                    id="new-contactName"
                    value={newCompany.contactName}
                    onChange={(e) => {
                      setNewCompany((s) => ({
                        ...s,
                        contactName: e.target.value,
                      }));
                    }}
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="new-contactPhone">
                    {fr.companies.contactPhone}
                  </Label>
                  <Input
                    id="new-contactPhone"
                    inputMode="tel"
                    value={newCompany.contactPhone}
                    onChange={(e) => {
                      setNewCompany((s) => ({
                        ...s,
                        contactPhone: e.target.value,
                      }));
                    }}
                  />
                </div>
              </div>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="res-slot">{fr.reservations.slot}</Label>
            <Input
              id="res-slot"
              value={form.slot}
              onChange={(e) => {
                setForm((s) => ({ ...s, slot: e.target.value }));
              }}
              required
            />
            <div className="flex flex-wrap gap-1.5 pt-1">
              {SLOT_PRESETS.map((slot) => (
                <Button
                  key={slot}
                  type="button"
                  size="sm"
                  variant={form.slot === slot ? "default" : "outline"}
                  className="h-7 px-2 text-xs tabular-nums"
                  onClick={() => {
                    setForm((s) => ({ ...s, slot }));
                  }}
                >
                  {slot}
                </Button>
              ))}
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="res-covers">{fr.reservations.covers}</Label>
            <Input
              id="res-covers"
              inputMode="numeric"
              value={form.covers}
              onChange={(e) => {
                setForm((s) => ({ ...s, covers: e.target.value }));
              }}
              required
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="res-notes">{fr.reservations.notes}</Label>
            <Input
              id="res-notes"
              value={form.notes}
              onChange={(e) => {
                setForm((s) => ({ ...s, notes: e.target.value }));
              }}
            />
          </div>
          <div className="flex justify-end gap-2 sm:col-span-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setShowCreate(false);
              }}
            >
              {fr.common.cancel}
            </Button>
            <Button
              type="submit"
              disabled={
                pending ||
                (companyMode === "existing"
                  ? !form.companyId || companies.length === 0
                  : !newCompany.legalName.trim())
              }
            >
              {fr.common.add}
            </Button>
          </div>
        </form>
      ) : null}

      {!loaded ? (
        <div className="space-y-2">
          <Skeleton className="h-20 w-full rounded-xl" />
          <Skeleton className="h-20 w-full rounded-xl" />
        </div>
      ) : rows.length === 0 ? (
        <div className="border-border flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-4 py-14 text-center">
          <CalendarDays
            className="text-muted-foreground size-8 opacity-60"
            aria-hidden
          />
          <p className="text-sm font-medium">
            {fr.reservations.noReservations}
          </p>
          <p className="text-muted-foreground max-w-sm text-sm">
            {fr.reservations.noReservationsHint}
          </p>
          <Button
            type="button"
            className="mt-2"
            onClick={() => {
              setShowCreate(true);
            }}
          >
            <Plus className="size-4" aria-hidden />
            {fr.reservations.showCreate}
          </Button>
        </div>
      ) : (
        <ul className="space-y-2">
          {rows.map((r) => (
            <li
              key={r.id}
              className={cn(
                "border-border bg-card flex flex-col gap-3 rounded-xl border p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between",
              )}
            >
              <div className="flex min-w-0 items-start gap-3">
                <div className="bg-primary/10 text-primary flex size-12 shrink-0 flex-col items-center justify-center rounded-lg tabular-nums">
                  <span className="text-sm font-semibold leading-none">
                    {r.slot}
                  </span>
                </div>
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/admin/entreprises/${r.company.id}`}
                      className="truncate font-medium hover:underline"
                    >
                      {r.company.legalName}
                    </Link>
                    <Badge variant={statusVariant(r.status)}>
                      {statusLabel(r.status)}
                    </Badge>
                  </div>
                  <p className="text-muted-foreground flex items-center gap-1.5 text-sm">
                    <Users className="size-3.5" aria-hidden />
                    {fr.reservations.coversShort.replace(
                      "{n}",
                      String(r.covers),
                    )}
                  </p>
                  {r.notes ? (
                    <p className="text-muted-foreground truncate text-xs">
                      {r.notes}
                    </p>
                  ) : null}
                </div>
              </div>
              {r.status !== "SEATED" && r.status !== "CANCELLED" ? (
                <div className="flex flex-nowrap gap-2 self-end sm:self-center">
                  <Button
                    type="button"
                    size="sm"
                    className="shrink-0"
                    disabled={pending || !staffUserId}
                    onClick={() => {
                      startTransition(async () => {
                        try {
                          await convertReservationToOrderAction({
                            reservationId: r.id,
                            waiterId: staffUserId,
                          });
                          toast.success(fr.reservations.seat);
                          reload();
                        } catch {
                          toast.error(fr.common.error);
                        }
                      });
                    }}
                  >
                    {fr.reservations.seat}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="shrink-0"
                    disabled={pending}
                    onClick={() => {
                      startTransition(async () => {
                        try {
                          await cancelReservationAction({
                            reservationId: r.id,
                          });
                          toast.success(fr.common.cancel);
                          reload();
                        } catch {
                          toast.error(fr.common.error);
                        }
                      });
                    }}
                  >
                    {fr.reservations.cancel}
                  </Button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
