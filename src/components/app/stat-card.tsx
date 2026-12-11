import { cn } from "@/lib/utils";

type StatCardProps = {
  title: string;
  value: string | number;
  deltaPct?: number | null;
  description?: string;
  className?: string;
};

export function StatCard({
  title,
  value,
  deltaPct,
  description,
  className,
}: StatCardProps) {
  const delta = deltaPct === undefined || deltaPct === null ? null : deltaPct;

  return (
    <div
      className={cn(
        "bg-card border-border flex flex-col gap-1 rounded-xl border p-4 shadow-sm",
        className,
      )}
    >
      <p className="text-muted-foreground text-sm">{title}</p>
      <p className="tabular-nums text-2xl font-semibold tracking-tight">
        {value}
      </p>
      {delta !== null ? (
        <p
          className={cn(
            "tabular-nums text-sm font-medium",
            delta > 0 && "text-success",
            delta < 0 && "text-destructive",
            delta === 0 && "text-muted-foreground",
          )}
        >
          {delta > 0 ? "+" : ""}
          {delta} %
        </p>
      ) : null}
      {description ? (
        <p className="text-muted-foreground text-xs">{description}</p>
      ) : null}
    </div>
  );
}
