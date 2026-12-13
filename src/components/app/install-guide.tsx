"use client";

import { Download, Share } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { fr } from "@/i18n/fr";
import {
  detectInstallPlatform,
  isStandaloneDisplay,
  type InstallPlatform,
} from "@/lib/pwa-install";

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
  const [platform, setPlatform] = useState<InstallPlatform>("other");

  useEffect(() => {
    const isStandalone = isStandaloneDisplay({
      matchMediaStandalone: window.matchMedia("(display-mode: standalone)")
        .matches,
      navigatorStandalone:
        (navigator as Navigator & { standalone?: boolean }).standalone === true,
    });
    const nextPlatform = detectInstallPlatform(navigator.userAgent);
    queueMicrotask(() => {
      setStandalone(isStandalone);
      setPlatform(nextPlatform);
    });

    const onBip = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onBip);
    return () => window.removeEventListener("beforeinstallprompt", onBip);
  }, []);

  if (standalone) return null;

  const hint =
    platform === "ios"
      ? fr.offline.installHintIos
      : deferred || platform === "android"
        ? fr.offline.installHintAndroid
        : fr.offline.installHint;

  return (
    <div className="rounded-md border border-dashed border-border bg-muted/40 px-3 py-2 text-sm">
      <p className="font-medium">
        {fr.offline.installTitle.replace("{path}", pathLabel)}
      </p>
      <p className="text-muted-foreground mt-1">{hint}</p>
      {deferred ? (
        <Button
          className="mt-2"
          size="sm"
          onClick={() => {
            void deferred.prompt().then(() => setDeferred(null));
          }}
        >
          <Download className="size-4" aria-hidden />
          {fr.offline.installCta}
        </Button>
      ) : platform === "ios" ? (
        <p className="text-muted-foreground mt-2 inline-flex items-center gap-1 text-xs">
          <Share className="size-3.5" aria-hidden />
          {fr.offline.installIosShare}
        </p>
      ) : null}
    </div>
  );
}
