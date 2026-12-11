"use client";

import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { assignDeviceUsersAction } from "@/app/actions/devices";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { fr } from "@/i18n/fr";
import { cn } from "@/lib/utils";

export type StaffUserOption = {
  id: string;
  label: string;
  role: string;
};

type DeviceUsersPanelProps = {
  deviceId: string;
  staffUsers: StaffUserOption[];
  assignedUserIds: string[];
};

export function DeviceUsersPanel({
  deviceId,
  staffUsers,
  assignedUserIds,
}: DeviceUsersPanelProps) {
  const [selected, setSelected] = useState<string[]>(assignedUserIds);
  const [pending, startTransition] = useTransition();

  const dirty = useMemo(() => {
    if (selected.length !== assignedUserIds.length) return true;
    const set = new Set(assignedUserIds);
    return selected.some((id) => !set.has(id));
  }, [selected, assignedUserIds]);

  const toggle = (userId: string) => {
    setSelected((prev) =>
      prev.includes(userId)
        ? prev.filter((id) => id !== userId)
        : [...prev, userId],
    );
  };

  return (
    <div className="space-y-3">
      <div>
        <p className="text-sm font-medium">{fr.devices.usersTitle}</p>
        <p className="text-muted-foreground text-xs">{fr.devices.usersHint}</p>
      </div>
      <ul className="max-h-56 space-y-1 overflow-y-auto">
        {staffUsers.map((user) => {
          const checked = selected.includes(user.id);
          const roleLabel =
            fr.admin.roles[user.role as keyof typeof fr.admin.roles] ??
            user.role;
          return (
            <li key={user.id}>
              <label
                className={cn(
                  "hover:bg-muted/50 flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-sm transition-colors",
                  checked && "bg-muted/40",
                )}
              >
                <input
                  type="checkbox"
                  className="border-input size-4 rounded"
                  checked={checked}
                  onChange={() => {
                    toggle(user.id);
                  }}
                />
                <span className="min-w-0 flex-1 truncate font-medium">
                  {user.label}
                </span>
                <Badge variant="outline" className="shrink-0 font-normal">
                  {roleLabel}
                </Badge>
              </label>
            </li>
          );
        })}
      </ul>
      <div className="flex items-center justify-between gap-2">
        <p className="text-muted-foreground text-xs tabular-nums">
          {fr.devices.usersCount.replace("{n}", String(selected.length))}
        </p>
        <Button
          type="button"
          size="sm"
          disabled={pending || !dirty}
          onClick={() => {
            startTransition(async () => {
              try {
                const result = await assignDeviceUsersAction({
                  deviceId,
                  userIds: selected,
                });
                if (
                  result &&
                  typeof result === "object" &&
                  "ok" in result &&
                  result.ok === false
                ) {
                  toast.error(fr.common.error);
                  return;
                }
                toast.success(fr.devices.usersSaved);
              } catch {
                toast.error(fr.common.error);
              }
            });
          }}
        >
          {fr.devices.saveUsers}
        </Button>
      </div>
    </div>
  );
}
