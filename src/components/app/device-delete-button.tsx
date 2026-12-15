"use client";

import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { deleteDeviceAction } from "@/app/actions/devices";
import { useConfirm } from "@/components/app/confirm-dialog";
import { Button } from "@/components/ui/button";
import { fr } from "@/i18n/fr";

type DeviceDeleteButtonProps = {
  deviceId: string;
  deviceName: string;
};

export function DeviceDeleteButton({
  deviceId,
  deviceName,
}: DeviceDeleteButtonProps) {
  const confirm = useConfirm();
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="text-destructive hover:bg-destructive/10 hover:text-destructive shrink-0"
      disabled={pending}
      aria-label={fr.devices.deleteDevice}
      onClick={() => {
        void (async () => {
          const ok = await confirm({
            title: fr.devices.deleteConfirmTitle,
            description: fr.devices.deleteConfirmDescription.replace(
              "{name}",
              deviceName,
            ),
            confirmLabel: fr.common.delete,
            tone: "danger",
          });
          if (!ok) return;
          startTransition(async () => {
            try {
              await deleteDeviceAction({ deviceId });
              toast.success(fr.devices.deleteSuccess);
              router.refresh();
            } catch {
              toast.error(fr.common.error);
            }
          });
        })();
      }}
    >
      <Trash2 className="size-3.5" aria-hidden />
      {fr.common.delete}
    </Button>
  );
}
