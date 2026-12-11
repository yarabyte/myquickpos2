"use client";

import { useEffect, useState } from "react";
import { OfflineBadge } from "@/components/app/offline-badge";
import { RejectedOpsPanel } from "@/components/app/rejected-ops-panel";
import { InstallGuide } from "@/components/app/install-guide";
import {
  ensureOfflineRuntime,
  subscribeOfflineRuntime,
} from "@/offline/runtime-singleton";

type Props = {
  pathLabel: string;
  className?: string;
  showInstall?: boolean;
};

export function OfflineRuntime({
  pathLabel,
  className,
  showInstall = true,
}: Props) {
  const [rejectedOpen, setRejectedOpen] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [deviceId, setDeviceId] = useState<string | null>(null);

  useEffect(() => {
    ensureOfflineRuntime();
    return subscribeOfflineRuntime((state) => {
      setDeviceId(state.deviceId);
      setHasError(state.hasError);
    });
  }, []);

  return (
    <div className={className}>
      <div className="flex flex-wrap items-center gap-2">
        <OfflineBadge
          hasError={hasError}
          onOpenRejected={() => setRejectedOpen(true)}
        />
        {showInstall ? <InstallGuide pathLabel={pathLabel} /> : null}
        {deviceId ? (
          <span className="sr-only" data-device-id={deviceId}>
            {deviceId}
          </span>
        ) : null}
      </div>
      <RejectedOpsPanel open={rejectedOpen} onOpenChange={setRejectedOpen} />
    </div>
  );
}
