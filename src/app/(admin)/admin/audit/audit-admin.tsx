"use client";

import { ChevronDown, ChevronRight, ScrollText } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { fr } from "@/i18n/fr";
import {
  auditActionLabel,
  auditDomainKey,
  auditEntityTypeLabel,
} from "@/lib/audit-labels";
import { cn } from "@/lib/utils";

export type AuditLogView = {
  id: string;
  action: string;
  actorName: string | null;
  validatorName: string | null;
  deviceId: string | null;
  ip: string | null;
  entityType: string | null;
  entityId: string | null;
  reason: string | null;
  before: unknown;
  after: unknown;
  createdAt: string;
};

const dateTimeFmt = new Intl.DateTimeFormat("fr-FR", {
  timeZone: "Africa/Douala",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

function domainBadgeClass(domain: string): string {
  switch (domain) {
    case "auth":
    case "pin":
      return "border-sky-500/30 bg-sky-500/10 text-sky-800 dark:text-sky-400";
    case "elevation":
    case "discount":
      return "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-400";
    case "payment":
    case "invoice":
    case "cash":
      return "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400";
    case "quote":
    case "company":
    case "reservation":
      return "border-violet-500/30 bg-violet-500/10 text-violet-800 dark:text-violet-400";
    default:
      return "border-border bg-muted text-muted-foreground";
  }
}

function domainLabel(domain: string): string {
  return (
    (fr.audit.domains as Record<string, string>)[domain] ??
    fr.audit.domains.other
  );
}

function formatJson(value: unknown): string {
  if (value == null) return "—";
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

function shortId(id: string | null): string {
  if (!id) return "—";
  if (id.length <= 12) return id;
  return `${id.slice(0, 8)}…`;
}

export function AuditAdmin({ logs }: { logs: AuditLogView[] }) {
  const [openId, setOpenId] = useState<string | null>(null);

  const countLabel = useMemo(
    () => fr.audit.count.replace("{n}", String(logs.length)),
    [logs.length],
  );

  if (logs.length === 0) {
    return (
      <div className="border-border flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-4 py-14 text-center">
        <ScrollText
          className="text-muted-foreground size-8 opacity-60"
          aria-hidden
        />
        <p className="text-sm font-medium">{fr.audit.empty}</p>
        <p className="text-muted-foreground max-w-sm text-sm">
          {fr.audit.emptyHint}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-muted-foreground text-sm tabular-nums">{countLabel}</p>
      <div className="border-border overflow-hidden rounded-xl border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10" />
              <TableHead>{fr.audit.colWhen}</TableHead>
              <TableHead>{fr.audit.colAction}</TableHead>
              <TableHead className="hidden sm:table-cell">
                {fr.audit.colActor}
              </TableHead>
              <TableHead className="hidden md:table-cell">
                {fr.audit.colEntity}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {logs.map((log) => {
              const open = openId === log.id;
              const domain = auditDomainKey(log.action);
              const hasDetail = Boolean(
                log.reason ||
                log.ip ||
                log.deviceId ||
                log.validatorName ||
                log.before != null ||
                log.after != null ||
                log.entityId,
              );
              return (
                <AuditRow
                  key={log.id}
                  log={log}
                  open={open}
                  domain={domain}
                  hasDetail={hasDetail}
                  onToggle={() => {
                    setOpenId((id) => (id === log.id ? null : log.id));
                  }}
                />
              );
            })}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

function AuditRow({
  log,
  open,
  domain,
  hasDetail,
  onToggle,
}: {
  log: AuditLogView;
  open: boolean;
  domain: string;
  hasDetail: boolean;
  onToggle: () => void;
}) {
  return (
    <>
      <TableRow
        className={cn(hasDetail && "cursor-pointer", open && "bg-muted/40")}
        onClick={() => {
          if (hasDetail) onToggle();
        }}
      >
        <TableCell className="w-10">
          {hasDetail ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-8"
              aria-expanded={open}
              aria-label={open ? fr.audit.hideDetails : fr.audit.showDetails}
              onClick={(e) => {
                e.stopPropagation();
                onToggle();
              }}
            >
              {open ? (
                <ChevronDown className="size-4" />
              ) : (
                <ChevronRight className="size-4" />
              )}
            </Button>
          ) : null}
        </TableCell>
        <TableCell className="text-muted-foreground whitespace-nowrap tabular-nums text-xs">
          {dateTimeFmt.format(new Date(log.createdAt))}
          <p className="mt-0.5 sm:hidden">{log.actorName ?? fr.audit.system}</p>
        </TableCell>
        <TableCell>
          <div className="flex flex-col gap-1">
            <span className="font-medium">{auditActionLabel(log.action)}</span>
            <Badge
              variant="outline"
              className={cn("w-fit", domainBadgeClass(domain))}
            >
              {domainLabel(domain)}
            </Badge>
          </div>
        </TableCell>
        <TableCell className="hidden sm:table-cell">
          {log.actorName ?? (
            <span className="text-muted-foreground">{fr.audit.system}</span>
          )}
        </TableCell>
        <TableCell className="hidden md:table-cell">
          <span>{auditEntityTypeLabel(log.entityType)}</span>
          {log.entityId ? (
            <span
              className="text-muted-foreground ml-1 font-mono text-xs"
              title={log.entityId}
            >
              {shortId(log.entityId)}
            </span>
          ) : null}
        </TableCell>
      </TableRow>
      {open ? (
        <TableRow className="bg-muted/20 hover:bg-muted/20">
          <TableCell colSpan={5} className="px-4 py-4">
            <div className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
              <DetailItem label={fr.audit.technicalCode}>
                <code className="font-mono text-xs">{log.action}</code>
              </DetailItem>
              {log.validatorName ? (
                <DetailItem label={fr.audit.validator}>
                  {log.validatorName}
                </DetailItem>
              ) : null}
              {log.reason ? (
                <DetailItem label={fr.audit.reason}>{log.reason}</DetailItem>
              ) : null}
              {log.ip ? (
                <DetailItem label={fr.audit.ip}>
                  <span className="font-mono text-xs">{log.ip}</span>
                </DetailItem>
              ) : null}
              {log.deviceId ? (
                <DetailItem label={fr.audit.device}>
                  <span className="font-mono text-xs" title={log.deviceId}>
                    {shortId(log.deviceId)}
                  </span>
                </DetailItem>
              ) : null}
              {log.entityType || log.entityId ? (
                <DetailItem label={fr.audit.colEntity}>
                  {auditEntityTypeLabel(log.entityType)}
                  {log.entityId ? (
                    <span className="text-muted-foreground ml-1 font-mono text-xs">
                      {log.entityId}
                    </span>
                  ) : null}
                </DetailItem>
              ) : null}
            </div>
            {(log.before != null || log.after != null) && (
              <div className="mt-4 grid gap-3 lg:grid-cols-2">
                <JsonBlock label={fr.audit.before} value={log.before} />
                <JsonBlock label={fr.audit.after} value={log.after} />
              </div>
            )}
          </TableCell>
        </TableRow>
      ) : null}
    </>
  );
}

function DetailItem({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div>
      <p className="text-muted-foreground text-xs font-medium">{label}</p>
      <div className="mt-0.5">{children}</div>
    </div>
  );
}

function JsonBlock({ label, value }: { label: string; value: unknown }) {
  return (
    <div>
      <p className="text-muted-foreground mb-1 text-xs font-medium">{label}</p>
      <pre className="bg-background border-border max-h-48 overflow-auto rounded-lg border p-3 font-mono text-[11px] leading-relaxed">
        {formatJson(value)}
      </pre>
    </div>
  );
}
