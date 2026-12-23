"use client";

import { Download, Share, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { fr } from "@/i18n/fr";
import {
  detectInstallPlatform,
  isStandaloneDisplay,
  type InstallPlatform,
} from "@/lib/pwa-install";

const DISMISS_KEY = "mq-client-pwa-dismissed";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

type Props = {
  restaurantName: string;
};

export function ClientInstallBanner({ restaurantName }: Props) {
  const [visible, setVisible] = useState(false);
  const [platform, setPlatform] = useState<InstallPlatform>("other");
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(
    null,
  );

  useEffect(() => {
    const standalone = isStandaloneDisplay({
      matchMediaStandalone: window.matchMedia("(display-mode: standalone)")
        .matches,
      navigatorStandalone:
        (navigator as Navigator & { standalone?: boolean }).standalone === true,
    });
    if (standalone) return;
    if (window.localStorage.getItem(DISMISS_KEY) === "1") return;

    const nextPlatform = detectInstallPlatform(navigator.userAgent);
    queueMicrotask(() => {
      setPlatform(nextPlatform);
      setVisible(true);
    });

    const onBip = (event: Event) => {
      event.preventDefault();
      setDeferred(event as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onBip);
    return () => window.removeEventListener("beforeinstallprompt", onBip);
  }, []);

  if (!visible) return null;

  const hint =
    platform === "ios"
      ? fr.client.installHintIos
      : deferred
        ? fr.client.installHintAndroid
        : platform === "android"
          ? fr.client.installHintAndroid
          : fr.client.installHintOther;

  return (
    <aside className="bg-background text-foreground mx-auto mb-3 w-full max-w-md rounded-2xl p-3 shadow-sm ring-1 ring-border/60">
      <div className="flex items-start gap-3">
        {/* Icône PWA générée depuis le logo restaurant. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/api/icons/192"
          alt=""
          width={48}
          height={48}
          className="size-12 shrink-0 rounded-xl"
        />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">
            {fr.client.installTitle.replace("{name}", restaurantName)}
          </p>
          <p className="text-muted-foreground mt-1 text-xs leading-relaxed">
            {hint}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {deferred ? (
              <Button
                type="button"
                size="sm"
                className="min-h-10"
                onClick={() => {
                  void deferred.prompt().then(() => {
                    setDeferred(null);
                    setVisible(false);
                  });
                }}
              >
                <Download className="size-4" aria-hidden />
                {fr.client.installCta}
              </Button>
            ) : platform === "ios" ? (
              <span className="text-muted-foreground inline-flex items-center gap-1 text-xs">
                <Share className="size-3.5" aria-hidden />
                Partager
              </span>
            ) : null}
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="min-h-10"
              onClick={() => {
                window.localStorage.setItem(DISMISS_KEY, "1");
                setVisible(false);
              }}
            >
              <X className="size-4" aria-hidden />
              {fr.client.installDismiss}
            </Button>
          </div>
        </div>
      </div>
    </aside>
  );
}
