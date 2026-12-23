"use client";

import { Gift, QrCode, Ticket } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import QRCode from "qrcode";
import { acceptGiftAction } from "@/app/actions/customer-vouchers";
import { GuestChrome } from "@/components/app/guest-chrome";
import { Button } from "@/components/ui/button";
import { fr } from "@/i18n/fr";
import { cn } from "@/lib/utils";

type GiftAcceptProps = {
  token: string;
  restaurantName?: string;
  logoUrl?: string | null;
};

export function GiftAccept({
  token,
  restaurantName = "Restaurant",
  logoUrl = null,
}: GiftAcceptProps) {
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [voucherQr, setVoucherQr] = useState<string | null>(null);
  const [displayCode, setDisplayCode] = useState<string | null>(null);

  return (
    <GuestChrome name={restaurantName} logoUrl={logoUrl}>
      <main className="flex flex-1 flex-col gap-5">
        <header className="space-y-2 pt-1 text-center">
          <span className="bg-accent text-accent-foreground mx-auto flex size-14 items-center justify-center rounded-2xl">
            <Gift className="size-7" aria-hidden />
          </span>
          <h1 className="text-2xl font-semibold tracking-tight">
            {fr.client.giftAcceptTitle}
          </h1>
          <p className="text-muted-foreground text-sm leading-relaxed">
            {fr.client.giftAcceptHint}
          </p>
        </header>

        {ok && voucherQr ? (
          <section className="bg-card flex flex-col items-center gap-4 rounded-3xl p-5 shadow-sm ring-1 ring-border/60">
            <div className="flex items-center gap-2">
              <Ticket className="text-primary size-4" aria-hidden />
              <p className="text-sm font-semibold">
                {fr.client.giftAcceptedTitle}
              </p>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={voucherQr}
              alt={fr.client.giftVoucherQrAlt}
              className="size-56 rounded-xl bg-white p-2"
            />
            {displayCode ? (
              <p className="font-mono text-2xl font-semibold tracking-widest">
                {displayCode}
              </p>
            ) : null}
            <p className="text-muted-foreground text-center text-xs leading-relaxed">
              {fr.client.giftAcceptedQrHint}
            </p>
            <Button asChild className="min-h-12 w-full rounded-xl">
              <Link href="/c">{fr.client.giftGoHome}</Link>
            </Button>
          </section>
        ) : (
          <section className="bg-card space-y-4 rounded-3xl p-5 shadow-sm ring-1 ring-border/60">
            <div className="bg-secondary/70 flex items-start gap-3 rounded-2xl p-3">
              <QrCode
                className="text-muted-foreground mt-0.5 size-5 shrink-0"
                aria-hidden
              />
              <p className="text-muted-foreground text-xs leading-relaxed">
                {fr.client.giftAcceptSteps}
              </p>
            </div>
            <Button
              asChild
              variant="outline"
              className="min-h-12 w-full rounded-xl"
            >
              <Link href="/c">{fr.client.title}</Link>
            </Button>
            <Button
              type="button"
              className="bg-accent text-accent-foreground hover:bg-accent/90 min-h-12 w-full rounded-xl"
              disabled={pending}
              onClick={() => {
                startTransition(async () => {
                  const res = await acceptGiftAction({ token });
                  if (res.ok) {
                    setOk(true);
                    setMessage(null);
                    try {
                      const dataUrl = await QRCode.toDataURL(res.publicToken, {
                        width: 480,
                        margin: 2,
                        errorCorrectionLevel: "M",
                      });
                      setVoucherQr(dataUrl);
                      setDisplayCode(res.displayCode ?? null);
                    } catch {
                      setMessage(fr.client.giftAcceptedNoQr);
                    }
                  } else if (res.reason === "UNAUTHORIZED") {
                    setMessage(fr.client.giftNeedLogin);
                  } else if (res.reason === "RATE_LIMIT") {
                    setMessage(fr.client.giftRateLimit);
                  } else {
                    setMessage(fr.client.giftInvalid);
                  }
                });
              }}
            >
              {fr.client.giftAcceptCta}
            </Button>
            {message ? (
              <p
                className={cn(
                  "text-center text-sm",
                  ok ? "text-foreground" : "text-destructive",
                )}
                role="status"
              >
                {message}
              </p>
            ) : null}
          </section>
        )}
      </main>
    </GuestChrome>
  );
}
