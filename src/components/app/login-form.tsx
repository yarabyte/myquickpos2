"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  requestStaffOtpAction,
  verifyStaffOtpAction,
} from "@/app/actions/auth";
import { verifyPinAction } from "@/app/actions/pin";
import { OtpInput } from "@/components/app/otp-input";
import { PinPad } from "@/components/app/pin-pad";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { normalizePhone } from "@/lib/phone";
import { cn } from "@/lib/utils";
import { fr } from "@/i18n/fr";

type LoginTab = "otp" | "pin";

type LoginFormProps = {
  /** Prefer PIN when a device cookie is already present. */
  initialTab?: LoginTab;
};

export function LoginForm({ initialTab = "pin" }: LoginFormProps) {
  const router = useRouter();
  const [tab, setTab] = useState<LoginTab>(initialTab);
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [step, setStep] = useState<"phone" | "otp">("phone");
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [pin, setPin] = useState("");
  const [pending, startTransition] = useTransition();
  const phoneInputRef = useRef<HTMLInputElement>(null);
  const otpVerifyLock = useRef(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = window.setTimeout(() => {
      setCooldown((c) => c - 1);
    }, 1000);
    return () => {
      window.clearTimeout(id);
    };
  }, [cooldown]);

  function currentPhoneValue(): string {
    const fromDom = phoneInputRef.current?.value ?? "";
    return (fromDom || phone).trim();
  }

  function staffPhoneE164(): string | null {
    const trimmed = currentPhoneValue();
    if (!trimmed) return null;
    const candidate = trimmed.startsWith("+")
      ? trimmed
      : trimmed.startsWith("237")
        ? `+${trimmed}`
        : `+237${trimmed.replace(/^0+/, "")}`;
    return normalizePhone(candidate);
  }

  function sendOtp() {
    startTransition(async () => {
      setError(null);
      const e164 = staffPhoneE164();
      if (!e164) {
        setError(fr.login.phoneInvalid);
        return;
      }
      const result = await requestStaffOtpAction({ phone: e164 });
      if ("status" in result && result.status === 429) {
        setError("Trop de demandes. Réessayez plus tard.");
        return;
      }
      setPhone(e164);
      setStep("otp");
      setCooldown(
        "retryAfterSeconds" in result ? result.retryAfterSeconds : 60,
      );
    });
  }

  function verifyOtp(code: string) {
    if (pending || otpVerifyLock.current || code.length !== 6) return;
    otpVerifyLock.current = true;
    startTransition(async () => {
      setError(null);
      const result = await verifyStaffOtpAction({ phone, code });
      if (!result.ok) {
        otpVerifyLock.current = false;
        setError("Code invalide ou expiré");
        setOtp("");
        return;
      }
      router.push(result.redirectTo);
    });
  }

  function onOtp(next: string) {
    setOtp(next);
    setError(null);
    if (next.length === 6) {
      verifyOtp(next);
    }
  }

  function submitPin(candidate: string) {
    if (pending || candidate.length !== 4) return;
    startTransition(async () => {
      setError(null);
      const result = await verifyPinAction({ pin: candidate });
      if (!result.ok) {
        setError(
          result.reason === "DEVICE"
            ? "Appareil non enregistré"
            : result.reason === "LOCKED"
              ? fr.pin.locked
              : result.reason === "RATE_LIMIT"
                ? "Trop de tentatives. Réessayez dans une minute."
                : "PIN incorrect",
        );
        setPin("");
        return;
      }
      const home =
        result.role === "CASHIER"
          ? "/caisse"
          : result.role === "WAITER"
            ? "/salle"
            : "/admin";
      router.refresh();
      router.push(home);
    });
  }

  function onPin(next: string) {
    setPin(next);
    setError(null);
    if (next.length === 4) {
      submitPin(next);
    }
  }

  const tabs: Array<{ id: LoginTab; label: string }> = [
    { id: "pin", label: "PIN" },
    { id: "otp", label: "OTP" },
  ];

  return (
    <div className="w-full max-w-md">
      <div
        role="tablist"
        aria-label="Mode de connexion"
        className="bg-muted grid w-full grid-cols-2 gap-1 rounded-xl p-1"
      >
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            className={cn(
              "min-h-11 rounded-lg px-2 py-2 text-sm font-medium transition-colors",
              tab === item.id
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
            onClick={() => {
              setError(null);
              setTab(item.id);
            }}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === "otp" ? (
        <div className="space-y-4 pt-4" role="tabpanel">
          {step === "phone" ? (
            <>
              <div className="space-y-2">
                <Label htmlFor="phone">{fr.login.phoneLabel}</Label>
                <div className="flex gap-2">
                  <span className="bg-secondary text-secondary-foreground flex min-h-12 items-center rounded-xl px-3 text-sm">
                    +237
                  </span>
                  <Input
                    ref={phoneInputRef}
                    id="phone"
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder={fr.login.phonePlaceholder}
                    value={phone}
                    onChange={(e) => {
                      setPhone(e.target.value);
                    }}
                    onInput={(e) => {
                      setPhone(e.currentTarget.value);
                    }}
                    className="min-h-12 rounded-xl"
                  />
                </div>
              </div>
              <Button
                className="min-h-12 w-full rounded-xl"
                disabled={pending}
                onClick={sendOtp}
              >
                {fr.login.sendOtp}
              </Button>
            </>
          ) : (
            <>
              <p className="text-muted-foreground text-center text-sm">
                {fr.login.otpHint}
              </p>
              <OtpInput value={otp} onChange={onOtp} disabled={pending} />
              <Button
                className="min-h-12 w-full rounded-xl"
                disabled={pending || otp.length !== 6}
                onClick={() => {
                  verifyOtp(otp);
                }}
              >
                {fr.login.verify}
              </Button>
              <Button
                variant="ghost"
                className="min-h-11 w-full"
                disabled={pending || cooldown > 0}
                onClick={sendOtp}
              >
                {cooldown > 0
                  ? `${fr.login.resend} (${cooldown}s)`
                  : fr.login.resend}
              </Button>
            </>
          )}
        </div>
      ) : null}

      {tab === "pin" ? (
        <div className="space-y-4 pt-4" role="tabpanel">
          <p className="text-muted-foreground text-center text-sm">
            {fr.login.pinTitle}
          </p>
          <PinPad value={pin} onChange={onPin} disabled={pending} />
        </div>
      ) : null}

      {error ? (
        <p className="text-destructive mt-4 text-center text-sm" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
