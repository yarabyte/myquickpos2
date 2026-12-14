export const DOUALA_TZ = "Africa/Douala";
export const DASHBOARD_MAX_DAYS = 366;

export type DashboardPreset = "today" | "yesterday" | "7d" | "30d";

export type DoualaYmd = { y: number; m: number; d: number };

export function ymdInDouala(date: Date): DoualaYmd {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: DOUALA_TZ,
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(date);
  const get = (type: string) =>
    Number(parts.find((part) => part.type === type)?.value ?? "0");
  return { y: get("year"), m: get("month"), d: get("day") };
}

/** Midnight of the given Douala calendar date, as UTC. */
export function doualaMidnightUtc(y: number, m: number, d: number): Date {
  return new Date(Date.UTC(y, m - 1, d - 1, 23, 0, 0, 0));
}

function addDoualaDays(ymd: DoualaYmd, days: number): DoualaYmd {
  const utc = new Date(Date.UTC(ymd.y, ymd.m - 1, ymd.d + days));
  return {
    y: utc.getUTCFullYear(),
    m: utc.getUTCMonth() + 1,
    d: utc.getUTCDate(),
  };
}

function compareYmd(a: DoualaYmd, b: DoualaYmd): number {
  if (a.y !== b.y) return a.y - b.y;
  if (a.m !== b.m) return a.m - b.m;
  return a.d - b.d;
}

export function presetPeriodRange(
  preset: DashboardPreset,
  now: Date = new Date(),
): { from: Date; to: Date } {
  const today = ymdInDouala(now);
  if (preset === "yesterday") {
    const yesterday = addDoualaDays(today, -1);
    return {
      from: doualaMidnightUtc(yesterday.y, yesterday.m, yesterday.d),
      to: doualaMidnightUtc(today.y, today.m, today.d),
    };
  }
  const startOffset = preset === "today" ? 0 : preset === "7d" ? 6 : 29;
  const start = addDoualaDays(today, -startOffset);
  const end = addDoualaDays(today, 1);
  return {
    from: doualaMidnightUtc(start.y, start.m, start.d),
    to: doualaMidnightUtc(end.y, end.m, end.d),
  };
}

export function customPeriodRange(
  fromYmd: DoualaYmd,
  toYmd: DoualaYmd,
): { from: Date; to: Date } {
  const start = compareYmd(fromYmd, toYmd) <= 0 ? fromYmd : toYmd;
  const end = compareYmd(fromYmd, toYmd) <= 0 ? toYmd : fromYmd;
  const exclusiveEnd = addDoualaDays(end, 1);
  return {
    from: doualaMidnightUtc(start.y, start.m, start.d),
    to: doualaMidnightUtc(exclusiveEnd.y, exclusiveEnd.m, exclusiveEnd.d),
  };
}

export function inclusiveDayCount(from: Date, to: Date): number {
  return Math.round((to.getTime() - from.getTime()) / 86_400_000);
}

export function formatDoualaDay(ymd: DoualaYmd): string {
  return new Intl.DateTimeFormat("fr-FR", {
    timeZone: DOUALA_TZ,
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(doualaMidnightUtc(ymd.y, ymd.m, ymd.d));
}
