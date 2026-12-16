import { Briefcase, MonitorSmartphone, Shield, Tablet } from "lucide-react";
import { redirect } from "next/navigation";
import { DeviceDeleteButton } from "@/components/app/device-delete-button";
import { DeviceNameEditor } from "@/components/app/device-name-editor";
import { DevicePairingPanel } from "@/components/app/device-pairing-panel";
import { DeviceLanTokensButton } from "@/components/app/device-lan-tokens-button";
import { DevicePrintTokenButton } from "@/components/app/device-print-token-button";
import { DeviceUsersPanel } from "@/components/app/device-users-panel";
import { Badge } from "@/components/ui/badge";
import { fr } from "@/i18n/fr";
import { deviceKindLabel, isPrintableDeviceKind } from "@/lib/device-kind";
import { prisma } from "@/lib/db";
import { Permission, Role, can } from "@/lib/rbac";
import { getSessionUser } from "@/lib/session";
import { cn } from "@/lib/utils";

const dateTimeFmt = new Intl.DateTimeFormat("fr-FR", {
  timeZone: "Africa/Douala",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

export default async function DevicesPage() {
  const user = await getSessionUser();
  if (!user || !can(user, Permission.DEVICE_MANAGE)) {
    redirect("/login");
  }

  const [devices, staffUsers] = await Promise.all([
    prisma.device.findMany({
      orderBy: { createdAt: "desc" },
      include: { users: true },
    }),
    prisma.user.findMany({
      where: {
        deletedAt: null,
        isActive: true,
        role: { in: [Role.WAITER, Role.CASHIER, Role.MANAGER, Role.ADMIN] },
      },
      orderBy: [{ role: "asc" }, { firstName: "asc" }],
    }),
  ]);

  const staffOptions = staffUsers.map((u) => ({
    id: u.id,
    label: `${u.firstName} ${u.lastName}`.trim() || u.phone,
    role: u.role,
  }));

  return (
    <main className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          {fr.devices.title}
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          {fr.devices.subtitle}
        </p>
      </div>

      <DevicePairingPanel />

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">{fr.devices.listTitle}</h2>
          <p className="text-muted-foreground text-xs tabular-nums">
            {fr.devices.deviceCount.replace("{n}", String(devices.length))}
          </p>
        </div>

        {devices.length === 0 ? (
          <div className="border-border flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-4 py-14 text-center">
            <MonitorSmartphone
              className="text-muted-foreground size-8 opacity-60"
              aria-hidden
            />
            <p className="text-sm font-medium">{fr.devices.empty}</p>
            <p className="text-muted-foreground max-w-sm text-sm">
              {fr.devices.emptyHint}
            </p>
          </div>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            {devices.map((d) => {
              const KindIcon =
                d.kind === "POS"
                  ? MonitorSmartphone
                  : d.kind === "MANAGER"
                    ? Briefcase
                    : d.kind === "ADMIN"
                      ? Shield
                      : Tablet;
              const kindLabel = deviceKindLabel(d.kind);
              return (
                <article
                  key={d.id}
                  className={cn(
                    "border-border space-y-4 rounded-xl border p-4",
                    !d.isActive && "opacity-70",
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-3">
                      <div className="bg-muted flex size-10 shrink-0 items-center justify-center rounded-full">
                        <KindIcon className="size-4" aria-hidden />
                      </div>
                      <div className="min-w-0">
                        {d.isActive ? (
                          <DeviceNameEditor
                            deviceId={d.id}
                            initialName={d.name}
                          />
                        ) : (
                          <h3 className="truncate font-semibold">{d.name}</h3>
                        )}
                        <p className="text-muted-foreground text-xs">
                          {kindLabel}
                          {" · "}
                          {d.lastSeenAt
                            ? `${fr.devices.lastSeen} ${dateTimeFmt.format(d.lastSeenAt)}`
                            : fr.devices.neverSeen}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-2">
                      <Badge
                        variant="outline"
                        className={
                          d.isActive
                            ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                            : "border-border bg-muted text-muted-foreground"
                        }
                      >
                        {d.isActive ? fr.devices.active : fr.devices.revoked}
                      </Badge>
                      <DeviceDeleteButton deviceId={d.id} deviceName={d.name} />
                    </div>
                  </div>

                  {d.isActive ? (
                    <>
                      {isPrintableDeviceKind(d.kind) ? (
                        <>
                          <DevicePrintTokenButton deviceId={d.id} />
                          <DeviceLanTokensButton deviceId={d.id} />
                        </>
                      ) : null}
                      <DeviceUsersPanel
                        deviceId={d.id}
                        staffUsers={staffOptions}
                        assignedUserIds={d.users.map((link) => link.userId)}
                      />
                    </>
                  ) : null}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
