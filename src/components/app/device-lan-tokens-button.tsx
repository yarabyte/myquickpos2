"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { issueLanHubTokensAction } from "@/app/actions/devices";
import { Button } from "@/components/ui/button";
import { fr } from "@/i18n/fr";

export function DeviceLanTokensButton({ deviceId }: { deviceId: string }) {
  const [pending, startTransition] = useTransition();
  const [tokens, setTokens] = useState<{
    cashierToken: string;
    tabletToken: string;
  } | null>(null);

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
              const result = await issueLanHubTokensAction({ deviceId });
              setTokens(result);
              toast.success(fr.devices.lanTokensReady);
            } catch {
              toast.error(fr.common.error);
            }
          });
        }}
      >
        {fr.devices.regenerateLanTokens}
      </Button>
      {tokens ? (
        <div className="space-y-2">
          <p className="text-muted-foreground text-xs">
            {fr.devices.lanTokensHint}
          </p>
          <p className="text-muted-foreground break-all font-mono text-xs">
            {fr.devices.lanCashierToken}
            <br />
            {tokens.cashierToken}
          </p>
          <p className="text-muted-foreground break-all font-mono text-xs">
            {fr.devices.lanTabletToken}
            <br />
            {tokens.tabletToken}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                void navigator.clipboard.writeText(tokens.cashierToken);
                toast.success(fr.devices.printTokenCopied);
              }}
            >
              {fr.devices.copyCashierToken}
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                void navigator.clipboard.writeText(tokens.tabletToken);
                toast.success(fr.devices.printTokenCopied);
              }}
            >
              {fr.devices.copyTabletToken}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
