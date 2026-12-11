"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { issuePrintAgentTokenAction } from "@/app/actions/devices";
import { Button } from "@/components/ui/button";
import { fr } from "@/i18n/fr";

export function DevicePrintTokenButton({ deviceId }: { deviceId: string }) {
  const [pending, startTransition] = useTransition();
  const [token, setToken] = useState<string | null>(null);

  return (
    <div className="space-y-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={pending}
        onClick={() => {
          startTransition(async () => {
            try {
              const result = await issuePrintAgentTokenAction({ deviceId });
              setToken(result.printToken);
              await navigator.clipboard.writeText(result.printToken);
              toast.success(fr.devices.printTokenCopied);
            } catch {
              toast.error(fr.common.error);
            }
          });
        }}
      >
        {fr.devices.regeneratePrintToken}
      </Button>
      {token ? (
        <p className="text-muted-foreground break-all font-mono text-xs">
          {fr.devices.printTokenHint}
          <br />
          {token}
        </p>
      ) : null}
    </div>
  );
}
