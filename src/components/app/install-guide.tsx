"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { fr } from "@/i18n/fr";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

type Props = {
  pathLabel: string;
};

export function InstallGuide({ pathLabel }: Props) {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(
    null,
  );
  const [standalone, setStandalone] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(display-mode: standalone)");
    const isStandalone =
      mq.matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    queueMicrotask(() => {
      setStandalone(isStandalone);
    });

    const onBip = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onBip);
    return () => window.removeEventListener("beforeinstallprompt", onBip);
  }, []);

  if (standalone) return null;

  return (
    <div className="rounded-md border border-dashed border-border bg-muted/40 px-3 py-2 text-sm">
      <p className="font-medium">
        {fr.offline.installTitle.replace("{path}", pathLabel)}
      </p>
      <p className="text-muted-foreground mt-1">{fr.offline.installHint}</p>
      {deferred ? (
        <Button
          className="mt-2"
          size="sm"
          onClick={() => {
            void deferred.prompt().then(() => setDeferred(null));
          }}
        >
          {fr.offline.installCta}
        </Button>
      ) : null}
    </div>
  );
}
