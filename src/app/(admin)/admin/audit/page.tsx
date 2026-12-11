import Link from "next/link";
import { redirect } from "next/navigation";
import {
  AuditAdmin,
  type AuditLogView,
} from "@/app/(admin)/admin/audit/audit-admin";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fr } from "@/i18n/fr";
import { prisma } from "@/lib/db";
import { Permission, can } from "@/lib/rbac";
import { getSessionUser } from "@/lib/session";

function personLabel(u: {
  firstName: string;
  lastName: string;
  phone: string;
}): string {
  const name = `${u.firstName} ${u.lastName}`.trim();
  return name || u.phone;
}

export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<{ action?: string }>;
}) {
  const user = await getSessionUser();
  if (!user || !can(user, Permission.AUDIT_VIEW)) {
    redirect("/login");
  }

  const params = await searchParams;
  const actionFilter = params.action?.trim() || undefined;

  const logs = await prisma.auditLog.findMany({
    ...(actionFilter
      ? {
          where: {
            action: { contains: actionFilter, mode: "insensitive" as const },
          },
        }
      : {}),
    orderBy: { createdAt: "desc" },
    take: 100,
  });

  const personIds = [
    ...new Set(
      logs
        .flatMap((l) => [l.actorId, l.validatorId])
        .filter((id): id is string => Boolean(id)),
    ),
  ];

  const people =
    personIds.length > 0
      ? await prisma.user.findMany({
          where: { id: { in: personIds } },
          select: { id: true, firstName: true, lastName: true, phone: true },
        })
      : [];

  const peopleById = new Map(people.map((p) => [p.id, personLabel(p)]));

  const views: AuditLogView[] = logs.map((log) => ({
    id: log.id,
    action: log.action,
    actorName: log.actorId ? (peopleById.get(log.actorId) ?? null) : null,
    validatorName: log.validatorId
      ? (peopleById.get(log.validatorId) ?? null)
      : null,
    deviceId: log.deviceId,
    ip: log.ip,
    entityType: log.entityType,
    entityId: log.entityId,
    reason: log.reason,
    before: log.before,
    after: log.after,
    createdAt: log.createdAt.toISOString(),
  }));

  return (
    <main className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          {fr.audit.title}
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          {fr.audit.subtitle}
        </p>
      </div>

      <form className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Input
          name="action"
          defaultValue={actionFilter ?? ""}
          placeholder={fr.audit.filterPlaceholder}
          aria-label={fr.audit.filterAction}
          className="sm:max-w-sm"
        />
        <div className="flex gap-2">
          <Button type="submit">{fr.audit.filterSubmit}</Button>
          {actionFilter ? (
            <Button type="button" variant="outline" asChild>
              <Link href="/admin/audit">{fr.audit.filterClear}</Link>
            </Button>
          ) : null}
        </div>
      </form>

      <AuditAdmin logs={views} />
    </main>
  );
}
