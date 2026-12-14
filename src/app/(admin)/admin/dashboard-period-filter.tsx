"use client";

import { useEffect, useState } from "react";
import { CalendarDays } from "lucide-react";
import { fr as frLocale } from "react-day-picker/locale";
import type { DateRange } from "react-day-picker";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { fr } from "@/i18n/fr";
import {
  DASHBOARD_MAX_DAYS,
  customPeriodRange,
  formatDoualaDay,
  inclusiveDayCount,
  ymdInDouala,
  type DashboardPreset,
  type DoualaYmd,
} from "@/server/domain/dashboard-period";

export type DashboardFilter =
  | { kind: "preset"; preset: DashboardPreset }
  | { kind: "custom"; from: DoualaYmd; to: DoualaYmd };

type Props = {
  filter: DashboardFilter;
  disabled?: boolean;
  onChange: (filter: DashboardFilter) => void;
};

const PRESETS: Array<[DashboardPreset, string]> = [
  ["today", fr.dashboard.periodToday],
  ["yesterday", fr.dashboard.periodYesterday],
  ["7d", fr.dashboard.period7d],
  ["30d", fr.dashboard.period30d],
];

/** Noon in Douala so DayPicker timezone math stays on the intended day. */
function doualaNoon(ymd: DoualaYmd): Date {
  return new Date(Date.UTC(ymd.y, ymd.m - 1, ymd.d, 11, 0, 0, 0));
}

function previousMonth(ymd: DoualaYmd): DoualaYmd {
  if (ymd.m === 1) return { y: ymd.y - 1, m: 12, d: 1 };
  return { y: ymd.y, m: ymd.m - 1, d: 1 };
}

function endOfMonth(ymd: DoualaYmd): DoualaYmd {
  const lastDay = new Date(Date.UTC(ymd.y, ymd.m, 0)).getUTCDate();
  return { y: ymd.y, m: ymd.m, d: lastDay };
}

function customLabel(from: DoualaYmd, to: DoualaYmd): string {
  if (from.y === to.y && from.m === to.m && from.d === to.d) {
    return formatDoualaDay(from);
  }
  return `${formatDoualaDay(from)} – ${formatDoualaDay(to)}`;
}

function useMonthCount(): number {
  const [months, setMonths] = useState(1);
  useEffect(() => {
    const media = window.matchMedia("(min-width: 768px)");
    const update = () => setMonths(media.matches ? 2 : 1);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  return months;
}

export function DashboardPeriodFilter({ filter, disabled, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [today, setToday] = useState<DoualaYmd>(() => ymdInDouala(new Date()));
  const [draft, setDraft] = useState<DateRange | undefined>();
  const monthCount = useMonthCount();

  const customActive = filter.kind === "custom";
  const triggerLabel = customActive
    ? customLabel(filter.from, filter.to)
    : fr.dashboard.periodCustom;

  const draftLabel = draft?.from
    ? customLabel(ymdInDouala(draft.from), ymdInDouala(draft.to ?? draft.from))
    : fr.dashboard.periodCustomHint;

  function openPicker(nextOpen: boolean) {
    if (nextOpen) {
      setToday(ymdInDouala(new Date()));
      if (filter.kind === "custom") {
        setDraft({
          from: doualaNoon(filter.from),
          to: doualaNoon(filter.to),
        });
      } else {
        setDraft(undefined);
      }
    }
    setOpen(nextOpen);
  }

  function applyCustom() {
    if (!draft?.from) {
      toast.error(fr.dashboard.periodNeedRange);
      return;
    }
    const from = ymdInDouala(draft.from);
    const to = ymdInDouala(draft.to ?? draft.from);
    const range = customPeriodRange(from, to);
    if (inclusiveDayCount(range.from, range.to) > DASHBOARD_MAX_DAYS) {
      toast.error(fr.dashboard.periodTooLong);
      return;
    }
    onChange({ kind: "custom", from, to });
    setOpen(false);
  }

  const todayDate = doualaNoon(today);
  const startMonth = doualaNoon({ y: today.y - 2, m: 1, d: 1 });
  const lastNavMonth = doualaNoon(endOfMonth(today));
  const anchorMonth = draft?.from ? ymdInDouala(draft.from) : today;
  const displayMonth =
    monthCount > 1
      ? doualaNoon(previousMonth(anchorMonth))
      : doualaNoon(anchorMonth);

  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
      <div
        className="bg-muted/50 inline-flex flex-wrap gap-1 rounded-lg p-1"
        role="group"
        aria-label={fr.dashboard.periodFilter}
      >
        {PRESETS.map(([key, label]) => (
          <Button
            key={key}
            type="button"
            size="sm"
            variant={
              filter.kind === "preset" && filter.preset === key
                ? "default"
                : "ghost"
            }
            disabled={disabled}
            className="h-8"
            onClick={() => onChange({ kind: "preset", preset: key })}
          >
            {label}
          </Button>
        ))}
      </div>

      <Popover open={open} onOpenChange={openPicker}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            size="sm"
            variant={customActive ? "default" : "outline"}
            disabled={disabled}
            className="h-8 max-w-full justify-start gap-2"
            aria-label={fr.dashboard.periodCustom}
          >
            <CalendarDays className="size-4" />
            <span className="truncate">{triggerLabel}</span>
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="w-auto max-w-[calc(100vw-1.5rem)] overflow-hidden p-0"
        >
          <div className="border-border space-y-1 border-b px-4 py-3">
            <p className="text-sm font-medium">{fr.dashboard.periodCustom}</p>
            <p className="text-muted-foreground text-xs">{draftLabel}</p>
          </div>
          <Calendar
            key={`${monthCount}-${open ? "open" : "closed"}`}
            mode="range"
            locale={frLocale}
            timeZone="Africa/Douala"
            noonSafe
            weekStartsOn={1}
            captionLayout="dropdown"
            numberOfMonths={monthCount}
            startMonth={startMonth}
            endMonth={lastNavMonth}
            selected={draft}
            onSelect={setDraft}
            defaultMonth={displayMonth}
            disabled={{ after: todayDate }}
            formatters={{
              formatMonthDropdown: (date) =>
                date.toLocaleString("fr-FR", {
                  month: "long",
                  timeZone: "Africa/Douala",
                }),
            }}
          />
          <div className="border-border flex justify-end gap-2 border-t px-3 py-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setOpen(false)}
            >
              {fr.common.cancel}
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={!draft?.from}
              onClick={applyCustom}
            >
              {fr.dashboard.periodApply}
            </Button>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}
