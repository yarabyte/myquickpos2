"use client";

import { Download, Share } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { fr } from "@/i18n/fr";
import {
  detectInstallPlatform,
  ensureInstallPromptCapture,
  getDeferredInstallPrompt,
  isStandaloneDisplay,
  promptInstall,
  subscribeInstallPrompt,
  type BeforeInstallPromptEvent,
  type InstallPlatform,
} from "@/lib/pwa-install";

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
    ensureInstallPromptCapture();
    const sync = () => {
      const isStandalone = isStandaloneDisplay({
        matchMediaStandalone: window.matchMedia("(display-mode: standalone)")
          .matches,
        navigatorStandalone:
          (navigator as Navigator & { standalone?: boolean }).standalone ===
          true,
      });
      setStandalone(isStandalone);
      setPlatform(detectInstallPlatform(navigator.userAgent));
      setDeferred(getDeferredInstallPrompt());
    };
    queueMicrotask(sync);
    return subscribeInstallPrompt(sync);
  }, []);

  if (standalone) return null;

  const hint =
    platform === "ios"
      ? fr.offline.installHintIos
      : platform === "android"
        ? fr.offline.installHintAndroid
        : fr.offline.installHint;

  return (
    <div className="border-border bg-muted/40 w-full rounded-md border border-dashed px-3 py-2 text-sm">
      <p className="font-medium">
        {fr.offline.installTitle.replace("{path}", pathLabel)}
      </p>
      <p className="text-muted-foreground mt-1">{hint}</p>
      {platform === "android" && !deferred ? (
        <p className="text-muted-foreground mt-1">
          {fr.offline.installHintAndroidMenu}
        </p>
      ) : null}
      {deferred ? (
        <Button
          className="mt-2 h-11"
          type="button"
          onClick={() => {
            void promptInstall();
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
