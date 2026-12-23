"use client";

import { Gift, LogOut, QrCode, Sparkles, Ticket, Trash2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState, useTransition } from "react";
import QRCode from "qrcode";
import { toast } from "sonner";
import {
  completeCustomerSignupAction,
  deleteMyAccountAction,
  getCustomerMeAction,
  logoutCustomerAction,
  requestCustomerOtpAction,
  updateMyConsentsAction,
  updateMyProfileAction,
  verifyCustomerLoginAction,
} from "@/app/actions/customer-auth";
import {
  acceptIncomingGiftAction,
  getMyLoyaltyAction,
  offerGiftAction,
} from "@/app/actions/customer-vouchers";
import { BrandMark } from "@/components/app/brand-mark";
import {
  ClientFooterNav,
  type ClientTab,
} from "@/components/app/client-footer-nav";
import { useConfirm } from "@/components/app/confirm-dialog";
import { OtpInput } from "@/components/app/otp-input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fr } from "@/i18n/fr";
import { cn } from "@/lib/utils";
import type { SignedInCustomer } from "@/server/services/customer-me";

type Step = "boot" | "phone" | "otp" | "signup" | "home" | "qr";

type Me = SignedInCustomer;

type VoucherRow = {
  id: string;
  productName: string;
  status: string;
  effectiveStatus: string;
  kind?: string;
  publicToken: string;
  displayCode?: string;
  expiresAt: Date | string | null;
  transferredOnce: boolean;
  redeemedTicketId?: string | null;
  redeemedAt?: Date | string | null;
  owned?: boolean;
};

type IncomingGiftRow = {
  transferId: string;
  voucherId: string;
  productName: string;
  expiresAt: Date | string;
};

const doualaDateTime = new Intl.DateTimeFormat("fr-FR", {
  timeZone: "Africa/Douala",
  dateStyle: "short",
  timeStyle: "short",
});

function formatVoucherDateTime(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return doualaDateTime.format(date);
}

function voucherStatusLabel(status: string): string {
  return (
    fr.client.voucherStatus[status as keyof typeof fr.client.voucherStatus] ??
    status
  );
}

function voucherStatusClass(status: string): string {
  switch (status) {
    case "ACTIVE":
      return "border-success/30 bg-success/10 text-foreground";
    case "REDEEMED":
      return "border-border bg-muted text-muted-foreground";
    case "EXPIRED":
    case "CANCELLED":
      return "border-destructive/20 bg-destructive/5 text-destructive";
    case "TRANSFER_PENDING":
    case "TRANSFERRED":
      return "border-warning/40 bg-warning/15 text-foreground";
    case "PENDING_PAYMENT":
      return "border-info/30 bg-info/10 text-foreground";
    default:
      return "";
  }
}

type ClientSpaceProps = {
  /** Prefill from WhatsApp deep link `/c?p=+237…`. */
  initialPhone?: string;
  restaurantName?: string;
  logoUrl?: string | null;
  /** Already known on the server, so /c skips the boot spinner. */
  initialCustomer?: Me | null;
};

function profileFromCustomer(customer: Me | null) {
  return {
    firstName: customer?.firstName ?? "",
    lastName: customer?.lastName ?? "",
    birthDay: customer?.birthDay ? String(customer.birthDay) : "",
    birthMonth: customer?.birthMonth ? String(customer.birthMonth) : "",
  };
}

function localCameroonPhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.startsWith("237")) {
    return digits.slice(3);
  }
  return digits.replace(/^0+/, "");
}

function composeCameroonPhone(local: string): string {
  const digits = local.replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("237") && digits.length >= 12) {
    return `+${digits}`;
  }
  return `+237${digits.replace(/^0+/, "")}`;
}

function AuthSteps({ step }: { step: "phone" | "otp" | "signup" }) {
  const items = [
    { id: "phone", label: fr.client.stepPhone },
    { id: "otp", label: fr.client.stepOtp },
    { id: "signup", label: fr.client.stepProfile },
  ] as const;
  const current = items.findIndex((item) => item.id === step);
  return (
    <ol className="flex items-center gap-2" aria-label={fr.client.title}>
      {items.map((item, index) => {
        const done = index < current;
        const active = index === current;
        return (
          <li key={item.id} className="flex min-w-0 flex-1 items-center gap-2">
            <span
              className={cn(
                "flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
                active || done
                  ? "bg-primary text-primary-foreground"
                  : "bg-background text-muted-foreground",
              )}
            >
              {index + 1}
            </span>
            <span
              className={cn(
                "truncate text-xs font-medium",
                active ? "text-foreground" : "text-muted-foreground",
              )}
            >
              {item.label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function initials(first?: string | null, last?: string | null): string {
  const a = (first ?? "").trim().charAt(0);
  const b = (last ?? "").trim().charAt(0);
  return `${a}${b}`.toUpperCase() || "?";
}

function ConsentRow({
  label,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => {
        onChange(!checked);
      }}
      className={cn(
        "border-border flex min-h-12 w-full items-start gap-3 rounded-xl border px-3 py-3 text-left text-sm transition-colors",
        "hover:bg-muted/40 active:bg-muted/60 disabled:opacity-50",
      )}
    >
      <span
        className={cn(
          "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md border transition-colors",
          checked
            ? "border-primary bg-primary text-primary-foreground"
            : "border-input bg-background",
        )}
        aria-hidden
      >
        {checked ? (
          <svg viewBox="0 0 12 12" className="size-3" fill="none">
            <path
              d="M2.5 6.5 5 9l4.5-5.5"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        ) : null}
      </span>
      <span className="leading-snug">{label}</span>
    </button>
  );
}

function LoyaltyCard({
  loyaltyBalance,
  towardNext,
  needed,
  progressPct,
  showProgressSemantics,
}: {
  loyaltyBalance: number;
  towardNext: number;
  needed: number;
  progressPct: number;
  showProgressSemantics: boolean;
}) {
  return (
    <>
      <div className="flex items-center gap-2">
        <span className="bg-accent text-accent-foreground flex size-8 items-center justify-center rounded-xl">
          <Sparkles className="size-4" aria-hidden />
        </span>
        <h2 className="text-sm font-semibold">{fr.client.loyalty}</h2>
      </div>
      {needed > 0 ? (
        <>
          <div className="flex items-end justify-between gap-2">
            <div>
              <p className="text-muted-foreground text-xs">
                {fr.client.loyaltyBalance}
              </p>
              <p className="text-2xl font-semibold tracking-tight tabular-nums">
                {loyaltyBalance}
              </p>
            </div>
            <p className="text-muted-foreground max-w-[14rem] text-right text-xs leading-snug">
              {fr.client.loyaltyProgress
                .replace("{current}", String(towardNext))
                .replace("{needed}", String(needed))}
            </p>
          </div>
          <div
            className="bg-muted h-2.5 overflow-hidden rounded-full"
            {...(showProgressSemantics
              ? {
                  role: "progressbar" as const,
                  "aria-valuenow": towardNext,
                  "aria-valuemin": 0,
                  "aria-valuemax": needed,
                }
              : {})}
          >
            <div
              className="bg-accent h-full rounded-full transition-[width] duration-500"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </>
      ) : (
        <p className="text-muted-foreground text-sm">
          {fr.client.loyaltyEmpty}
        </p>
      )}
    </>
  );
}

export function ClientSpace({
  initialPhone = "",
  restaurantName = "Restaurant",
  logoUrl = null,
  initialCustomer = null,
}: ClientSpaceProps) {
  const confirm = useConfirm();
  const [step, setStep] = useState<Step>(initialCustomer ? "home" : "boot");
  const [phone, setPhone] = useState(() => localCameroonPhone(initialPhone));
  const [code, setCode] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [birthDay, setBirthDay] = useState("");
  const [birthMonth, setBirthMonth] = useState("");
  const [loyaltyConsent, setLoyaltyConsent] = useState(false);
  const [marketingConsent, setMarketingConsent] = useState(false);
  const [me, setMe] = useState<Me | null>(initialCustomer);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [isNew, setIsNew] = useState(false);
  const [loyaltyBalance, setLoyaltyBalance] = useState(0);
  const [towardNext, setTowardNext] = useState(0);
  const [loyaltyNeeded, setLoyaltyNeeded] = useState(0);
  const [vouchers, setVouchers] = useState<VoucherRow[]>([]);
  const [incomingGifts, setIncomingGifts] = useState<IncomingGiftRow[]>([]);
  const [tab, setTab] = useState<ClientTab>("home");
  const [voucherFilter, setVoucherFilter] = useState<"active" | "history">(
    "active",
  );
  const [voucherQrId, setVoucherQrId] = useState<string | null>(null);
  const [voucherQrUrl, setVoucherQrUrl] = useState<string | null>(null);
  const [profileForm, setProfileForm] = useState(() =>
    profileFromCustomer(initialCustomer),
  );
  const [giftPhone, setGiftPhone] = useState("");
  const [giftName, setGiftName] = useState("");
  const [giftMessage, setGiftMessage] = useState("");
  const [giftFor, setGiftFor] = useState<string | null>(null);

  function toE164Gift(raw: string): string | null {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const candidate = trimmed.startsWith("+")
      ? trimmed
      : trimmed.startsWith("237")
        ? `+${trimmed}`
        : `+237${trimmed.replace(/^0+/, "")}`;
    // Lightweight E.164 Cameroon check — full normalize server-side
    if (!/^\+[1-9]\d{7,14}$/.test(candidate)) return null;
    return candidate;
  }

  function loadLoyalty() {
    startTransition(async () => {
      const loy = await getMyLoyaltyAction();
      if (loy.ok) {
        setLoyaltyBalance(loy.balance);
        setTowardNext(loy.towardNext);
        setLoyaltyNeeded(loy.rule?.x ?? 0);
        setVouchers(
          loy.vouchers.map((v) => ({
            ...v,
            effectiveStatus: v.effectiveStatus,
          })),
        );
        setIncomingGifts(loy.incomingGifts ?? []);
      }
    });
  }

  function syncProfileForm(customer: Me) {
    setProfileForm({
      firstName: customer.firstName ?? "",
      lastName: customer.lastName ?? "",
      birthDay: customer.birthDay ? String(customer.birthDay) : "",
      birthMonth: customer.birthMonth ? String(customer.birthMonth) : "",
    });
  }

  useEffect(() => {
    if (initialCustomer) {
      loadLoyalty();
      void getCustomerMeAction();
      return;
    }
    startTransition(async () => {
      const res = await getCustomerMeAction();
      if (res.ok) {
        setMe(res.customer);
        syncProfileForm(res.customer);
        setStep("home");
        loadLoyalty();
        return;
      }
      setStep("phone");
    });
  }, [initialCustomer]);

  useEffect(() => {
    if (step !== "home" || !me) return;
    function refreshIfVisible() {
      if (document.visibilityState === "visible") {
        loadLoyalty();
      }
    }
    document.addEventListener("visibilitychange", refreshIfVisible);
    window.addEventListener("focus", refreshIfVisible);
    const timer = window.setInterval(refreshIfVisible, 12_000);
    return () => {
      document.removeEventListener("visibilitychange", refreshIfVisible);
      window.removeEventListener("focus", refreshIfVisible);
      window.clearInterval(timer);
    };
  }, [step, me]);

  const voucherQrRow = useMemo(() => {
    if (!voucherQrId) return null;
    const row = vouchers.find((v) => v.id === voucherQrId);
    if (!row || row.effectiveStatus !== "ACTIVE") return null;
    return row;
  }, [voucherQrId, vouchers]);

  useEffect(() => {
    if (!voucherQrRow) return;
    let cancelled = false;
    void QRCode.toDataURL(voucherQrRow.publicToken, {
      width: 360,
      margin: 2,
      errorCorrectionLevel: "M",
    }).then((url) => {
      if (!cancelled) setVoucherQrUrl(url);
    });
    return () => {
      cancelled = true;
    };
  }, [voucherQrRow]);

  const activeVouchers = useMemo(
    () =>
      vouchers.filter((v) =>
        ["ACTIVE", "PENDING_PAYMENT", "TRANSFER_PENDING"].includes(
          v.effectiveStatus,
        ),
      ),
    [vouchers],
  );
  const historyVouchers = useMemo(
    () =>
      vouchers.filter((v) =>
        ["REDEEMED", "EXPIRED", "CANCELLED", "TRANSFERRED"].includes(
          v.effectiveStatus,
        ),
      ),
    [vouchers],
  );
  const visibleVouchers =
    voucherFilter === "active" ? activeVouchers : historyVouchers;

  useEffect(() => {
    if (step !== "qr" || !me?.qrToken) return;
    let cancelled = false;
    void QRCode.toDataURL(me.qrToken, {
      width: 280,
      margin: 1,
      errorCorrectionLevel: "M",
    }).then((url) => {
      if (!cancelled) setQrDataUrl(url);
    });
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: "screen") => Promise<unknown> };
    };
    let lock: { release: () => Promise<void> } | null = null;
    void nav.wakeLock
      ?.request("screen")
      .then((l) => {
        lock = l as { release: () => Promise<void> };
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      void lock?.release();
    };
  }, [step, me?.qrToken]);

  function sendOtp() {
    setError(null);
    startTransition(async () => {
      const res = await requestCustomerOtpAction({
        phone: composeCameroonPhone(phone),
      });
      if ("status" in res && res.status === 429) {
        setError("Trop de demandes. Réessayez plus tard.");
        return;
      }
      setIsNew(true);
      setCode("");
      setStep("otp");
    });
  }

  function verifyOtp(otpCode: string) {
    if (pending || otpCode.length !== 6) return;
    setError(null);
    startTransition(async () => {
      const login = await verifyCustomerLoginAction({
        phone: composeCameroonPhone(phone),
        code: otpCode,
      });
      if (login.ok) {
        const meRes = await getCustomerMeAction();
        if (meRes.ok) {
          setMe(meRes.customer);
          syncProfileForm(meRes.customer);
          setTab("home");
          setStep("home");
          loadLoyalty();
          return;
        }
      }
      if (
        !login.ok &&
        (login.reason === "INVALID" || login.reason === "EXPIRED")
      ) {
        setError("Code invalide ou expiré.");
        setCode("");
        return;
      }
      setStep("signup");
      setIsNew(true);
    });
  }

  function onOtpChange(next: string) {
    setCode(next);
    setError(null);
    if (next.length === 6) {
      verifyOtp(next);
    }
  }

  function completeSignup() {
    setError(null);
    startTransition(async () => {
      const day = birthDay ? Number.parseInt(birthDay, 10) : undefined;
      const month = birthMonth ? Number.parseInt(birthMonth, 10) : undefined;
      const res = await completeCustomerSignupAction({
        phone: composeCameroonPhone(phone),
        code,
        firstName,
        lastName,
        ...(day !== undefined ? { birthDay: day } : {}),
        ...(month !== undefined ? { birthMonth: month } : {}),
        loyaltyConsent,
        marketingConsent,
      });
      if (!res.ok) {
        setError(fr.common.error);
        return;
      }
      const nextMe: Me = {
        id: res.customerId,
        customerNumber: res.customerNumber,
        firstName,
        lastName,
        birthDay: day ?? null,
        birthMonth: month ?? null,
        loyaltyConsent,
        marketingConsent,
        qrToken: res.qrToken,
      };
      setMe(nextMe);
      syncProfileForm(nextMe);
      setTab("home");
      setStep("qr");
    });
  }

  function updateConsent(
    field: "loyaltyConsent" | "marketingConsent",
    value: boolean,
  ) {
    if (!me) return;
    setMe({ ...me, [field]: value });
    startTransition(async () => {
      try {
        await updateMyConsentsAction(
          field === "loyaltyConsent"
            ? { loyalty: value }
            : { marketing: value },
        );
        toast.success(fr.client.consentSaved);
      } catch {
        setMe({ ...me, [field]: !value });
        toast.error(fr.common.error);
      }
    });
  }

  const shell =
    "mx-auto flex min-h-dvh w-full max-w-md flex-col px-4 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:px-6";

  if (step === "boot") {
    return (
      <main className={shell}>
        <div className="flex flex-1 flex-col justify-center gap-4 py-12">
          <div className="bg-primary/10 h-8 w-40 animate-pulse rounded-md" />
          <div className="bg-background h-24 w-full animate-pulse rounded-2xl" />
          <div className="bg-background h-24 w-full animate-pulse rounded-2xl" />
        </div>
      </main>
    );
  }

  if (step === "qr" && me) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-5 px-6 pt-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <div className="flex items-center gap-3">
          <BrandMark name={restaurantName} logoUrl={logoUrl} size="sm" />
          <p className="text-sm font-semibold tracking-tight">
            {restaurantName}
          </p>
        </div>
        <div className="space-y-1 text-center">
          <p className="text-muted-foreground text-sm">{fr.client.myNumber}</p>
          <p className="text-3xl font-semibold tracking-tight tabular-nums">
            {me.customerNumber}
          </p>
          <p className="text-muted-foreground text-xs">{fr.client.qrHint}</p>
        </div>
        <div className="ring-accent/50 rounded-3xl bg-white p-4 shadow-sm ring-2">
          {qrDataUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- data URL QR
            <img
              src={qrDataUrl}
              alt="QR code client"
              className="size-[min(70vw,280px)]"
              width={280}
              height={280}
            />
          ) : (
            <div className="flex size-[min(70vw,280px)] items-center justify-center">
              <p className="text-muted-foreground text-sm">
                {fr.common.loading}
              </p>
            </div>
          )}
        </div>
        <Button
          type="button"
          variant="outline"
          className="min-h-12 w-full max-w-xs"
          onClick={() => {
            setStep("home");
          }}
        >
          {fr.common.back}
        </Button>
      </main>
    );
  }

  if (step === "home" && me) {
    const needed = loyaltyNeeded > 0 ? loyaltyNeeded : 0;
    const progressPct =
      needed > 0 ? Math.min(100, Math.round((towardNext / needed) * 100)) : 0;
    const displayName =
      `${me.firstName ?? ""} ${me.lastName ?? ""}`.trim() || fr.client.welcome;

    return (
      <main
        className={cn(
          shell,
          "gap-5 pb-[calc(4.5rem+max(0.75rem,env(safe-area-inset-bottom)))]",
        )}
      >
        {tab === "home" ? (
          <>
            <header className="space-y-4 pt-1">
              <div className="flex items-center gap-3">
                <BrandMark name={restaurantName} logoUrl={logoUrl} size="sm" />
                <p className="text-muted-foreground truncate text-sm font-medium">
                  {restaurantName}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <span
                  className="bg-primary text-primary-foreground flex size-12 shrink-0 items-center justify-center rounded-full text-sm font-semibold"
                  aria-hidden
                >
                  {initials(me.firstName, me.lastName)}
                </span>
                <div className="min-w-0 flex-1">
                  <h1 className="truncate text-2xl font-semibold tracking-tight">
                    {fr.client.hello.replace(
                      "{name}",
                      me.firstName?.trim() || displayName,
                    )}
                  </h1>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <Badge variant="outline" className="font-mono tabular-nums">
                      {me.customerNumber ?? "—"}
                    </Badge>
                  </div>
                </div>
              </div>
            </header>

            <Button
              type="button"
              className="bg-accent text-accent-foreground hover:bg-accent/90 min-h-14 w-full gap-2 rounded-2xl text-base"
              onClick={() => {
                setStep("qr");
              }}
            >
              <QrCode className="size-5" aria-hidden />
              {fr.client.showQr}
            </Button>

            <button
              type="button"
              className="border-accent/40 bg-card hover:bg-muted/40 w-full space-y-3 rounded-2xl border p-4 text-left shadow-sm transition-colors"
              onClick={() => {
                setTab("loyalty");
              }}
            >
              <LoyaltyCard
                loyaltyBalance={loyaltyBalance}
                towardNext={towardNext}
                needed={needed}
                progressPct={progressPct}
                showProgressSemantics={false}
              />
            </button>

            {activeVouchers.length > 0 ? (
              <button
                type="button"
                className="border-border bg-card hover:bg-muted/40 flex w-full items-center justify-between gap-3 rounded-2xl border p-4 text-left shadow-sm transition-colors"
                onClick={() => {
                  setTab("vouchers");
                  setVoucherFilter("active");
                }}
              >
                <div className="flex items-center gap-2">
                  <Ticket className="text-primary size-4" aria-hidden />
                  <span className="text-sm font-semibold">
                    {fr.client.vouchers}
                  </span>
                </div>
                <Badge className="tabular-nums">{activeVouchers.length}</Badge>
              </button>
            ) : null}
          </>
        ) : null}

        {tab === "loyalty" ? (
          <section className="space-y-4 pt-2">
            <header className="space-y-1">
              <h1 className="text-xl font-semibold tracking-tight">
                {fr.client.loyalty}
              </h1>
              <p className="text-muted-foreground text-sm">
                {fr.client.loyaltyHint}
              </p>
            </header>

            <section className="border-border bg-card space-y-3 rounded-2xl border p-4 shadow-sm">
              <LoyaltyCard
                loyaltyBalance={loyaltyBalance}
                towardNext={towardNext}
                needed={needed}
                progressPct={progressPct}
                showProgressSemantics
              />
            </section>
          </section>
        ) : null}

        {tab === "vouchers" ? (
          <section className="space-y-4 pt-2">
            <header className="space-y-1">
              <h1 className="text-xl font-semibold tracking-tight">
                {fr.client.vouchers}
              </h1>
              <p className="text-muted-foreground text-sm">
                {fr.client.vouchersEmptyHint}
              </p>
            </header>

            <div
              className="bg-muted grid grid-cols-2 gap-1 rounded-xl p-1"
              role="tablist"
            >
              <button
                type="button"
                role="tab"
                aria-selected={voucherFilter === "active"}
                className={cn(
                  "h-10 rounded-lg text-sm font-medium transition-colors",
                  voucherFilter === "active"
                    ? "bg-card text-foreground shadow-sm"
                    : "text-muted-foreground",
                )}
                onClick={() => {
                  setVoucherFilter("active");
                }}
              >
                {fr.client.vouchersActiveFilter}
                {activeVouchers.length > 0 ? ` (${activeVouchers.length})` : ""}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={voucherFilter === "history"}
                className={cn(
                  "h-10 rounded-lg text-sm font-medium transition-colors",
                  voucherFilter === "history"
                    ? "bg-card text-foreground shadow-sm"
                    : "text-muted-foreground",
                )}
                onClick={() => {
                  setVoucherFilter("history");
                }}
              >
                {fr.client.vouchersHistoryFilter}
                {historyVouchers.length > 0
                  ? ` (${historyVouchers.length})`
                  : ""}
              </button>
            </div>

            {voucherFilter === "active" && incomingGifts.length > 0 ? (
              <ul className="space-y-3">
                {incomingGifts.map((gift) => (
                  <li
                    key={gift.transferId}
                    className="border-warning/40 bg-warning/10 space-y-3 rounded-2xl border p-4 shadow-sm"
                  >
                    <div className="space-y-1">
                      <p className="text-sm font-semibold">
                        {gift.productName}
                      </p>
                      <p className="text-sm font-medium">
                        {fr.client.giftIncomingTitle}
                      </p>
                      <p className="text-muted-foreground text-xs">
                        {fr.client.giftIncomingHint}
                      </p>
                    </div>
                    <Button
                      type="button"
                      className="min-h-11 w-full"
                      disabled={pending}
                      onClick={() => {
                        startTransition(async () => {
                          const res = await acceptIncomingGiftAction({
                            transferId: gift.transferId,
                          });
                          if (res.ok) {
                            toast.success(fr.client.giftAcceptedTitle);
                            loadLoyalty();
                          } else {
                            toast.error(fr.client.giftInvalid);
                          }
                        });
                      }}
                    >
                      {fr.client.giftAcceptCta}
                    </Button>
                  </li>
                ))}
              </ul>
            ) : null}

            {visibleVouchers.length === 0 &&
            !(voucherFilter === "active" && incomingGifts.length > 0) ? (
              <div className="border-border flex flex-col items-center gap-1 rounded-2xl border border-dashed py-10 text-center">
                <Gift
                  className="text-muted-foreground size-8 opacity-50"
                  aria-hidden
                />
                <p className="text-sm font-medium">{fr.client.vouchersEmpty}</p>
              </div>
            ) : visibleVouchers.length > 0 ? (
              <ul className="space-y-3">
                {visibleVouchers.map((v) => {
                  const status = v.effectiveStatus;
                  const owned = v.owned !== false;
                  const canGift =
                    owned && !v.transferredOnce && status === "ACTIVE";
                  const canShowQr = owned && status === "ACTIVE";
                  return (
                    <li
                      key={v.id}
                      className="border-border bg-card space-y-3 rounded-2xl border p-4 shadow-sm"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 space-y-1">
                          <p className="text-sm font-semibold leading-snug">
                            {v.productName}
                          </p>
                          {v.kind ? (
                            <p className="text-muted-foreground text-xs">
                              {fr.client.voucherKind[
                                v.kind as keyof typeof fr.client.voucherKind
                              ] ?? v.kind}
                            </p>
                          ) : null}
                        </div>
                        <Badge
                          variant="outline"
                          className={cn(
                            "shrink-0 text-[10px]",
                            voucherStatusClass(status),
                          )}
                        >
                          {voucherStatusLabel(status)}
                        </Badge>
                      </div>
                      {status === "REDEEMED" && v.redeemedAt ? (
                        <p className="text-muted-foreground text-xs tabular-nums">
                          {fr.client.voucherUsedAt.replace(
                            "{datetime}",
                            formatVoucherDateTime(v.redeemedAt),
                          )}
                        </p>
                      ) : v.expiresAt ? (
                        <p className="text-muted-foreground text-xs tabular-nums">
                          Exp. {String(v.expiresAt).slice(0, 10)}
                        </p>
                      ) : null}

                      {canShowQr ? (
                        <div className="space-y-2">
                          <Button
                            type="button"
                            variant="secondary"
                            className="min-h-11 w-full gap-1.5"
                            onClick={() => {
                              setVoucherQrId((id) =>
                                id === v.id ? null : v.id,
                              );
                            }}
                          >
                            <QrCode className="size-4" aria-hidden />
                            {voucherQrId === v.id
                              ? fr.client.voucherHideQr
                              : fr.client.voucherShowQr}
                          </Button>
                          {voucherQrId === v.id &&
                          voucherQrRow?.id === v.id &&
                          voucherQrUrl ? (
                            <div className="flex flex-col items-center gap-2 rounded-xl bg-white p-3">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={voucherQrUrl}
                                alt={fr.client.giftVoucherQrAlt}
                                className="size-48"
                              />
                              {voucherQrRow.displayCode ? (
                                <p className="font-mono text-lg font-semibold tracking-widest">
                                  {voucherQrRow.displayCode}
                                </p>
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                      ) : null}

                      {canGift ? (
                        giftFor === v.id ? (
                          <form
                            className="border-border bg-muted/20 space-y-3 rounded-xl border p-3"
                            onSubmit={(e) => {
                              e.preventDefault();
                              const e164 = toE164Gift(giftPhone);
                              if (!e164) {
                                toast.error(fr.client.giftInvalidPhone);
                                return;
                              }
                              const name = giftName.trim();
                              if (!name) {
                                toast.error(fr.client.giftFail);
                                return;
                              }
                              startTransition(async () => {
                                const res = await offerGiftAction({
                                  voucherId: v.id,
                                  toPhone: e164,
                                  toName: name,
                                  ...(giftMessage.trim()
                                    ? { message: giftMessage.trim() }
                                    : {}),
                                });
                                if (res.ok) {
                                  setGiftPhone("");
                                  setGiftName("");
                                  setGiftMessage("");
                                  setGiftFor(null);
                                  toast.success(fr.client.giftOk);
                                  loadLoyalty();
                                } else {
                                  toast.error(fr.client.giftFail);
                                }
                              });
                            }}
                          >
                            <div className="space-y-1">
                              <p className="text-sm font-semibold">
                                {fr.client.giftOfferTitle}
                              </p>
                              <p className="text-muted-foreground text-xs leading-relaxed">
                                {fr.client.giftOfferHint}
                              </p>
                            </div>
                            <div className="space-y-1.5">
                              <Label htmlFor={`gift-name-${v.id}`}>
                                {fr.client.giftName}
                              </Label>
                              <Input
                                id={`gift-name-${v.id}`}
                                className="min-h-11"
                                placeholder={fr.client.giftNamePlaceholder}
                                value={giftName}
                                onChange={(e) => {
                                  setGiftName(e.target.value);
                                }}
                                autoComplete="given-name"
                                required
                              />
                            </div>
                            <div className="space-y-1.5">
                              <Label htmlFor={`gift-phone-${v.id}`}>
                                {fr.client.giftPhone}
                              </Label>
                              <div className="flex gap-2">
                                <span className="bg-muted text-muted-foreground flex items-center rounded-md px-3 text-sm tabular-nums">
                                  +237
                                </span>
                                <Input
                                  id={`gift-phone-${v.id}`}
                                  className="min-h-11 min-w-0 flex-1"
                                  placeholder={fr.client.giftPhonePlaceholder}
                                  value={giftPhone}
                                  onChange={(e) => {
                                    setGiftPhone(e.target.value);
                                  }}
                                  inputMode="tel"
                                  autoComplete="tel"
                                  required
                                />
                              </div>
                            </div>
                            <div className="space-y-1.5">
                              <Label htmlFor={`gift-msg-${v.id}`}>
                                {fr.client.giftMessage}
                              </Label>
                              <Input
                                id={`gift-msg-${v.id}`}
                                className="min-h-11"
                                placeholder={fr.client.giftMessagePlaceholder}
                                value={giftMessage}
                                onChange={(e) => {
                                  setGiftMessage(e.target.value);
                                }}
                                maxLength={200}
                              />
                            </div>
                            <div className="flex gap-2 pt-1">
                              <Button
                                type="button"
                                variant="outline"
                                className="min-h-11 flex-1"
                                onClick={() => {
                                  setGiftFor(null);
                                  setGiftPhone("");
                                  setGiftName("");
                                  setGiftMessage("");
                                }}
                              >
                                {fr.client.giftCancel}
                              </Button>
                              <Button
                                type="submit"
                                className="min-h-11 flex-1 gap-1.5"
                                disabled={pending}
                              >
                                <Gift className="size-3.5" aria-hidden />
                                {fr.client.giftOffer}
                              </Button>
                            </div>
                          </form>
                        ) : (
                          <Button
                            type="button"
                            variant="outline"
                            className="min-h-11 w-full gap-1.5"
                            onClick={() => {
                              setGiftFor(v.id);
                              setGiftPhone("");
                              setGiftName("");
                              setGiftMessage("");
                            }}
                          >
                            <Gift className="size-3.5" aria-hidden />
                            {fr.client.giftOffer}
                          </Button>
                        )
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </section>
        ) : null}

        {tab === "account" ? (
          <section className="space-y-4 pt-2">
            <header className="space-y-1">
              <h1 className="text-xl font-semibold tracking-tight">
                {fr.client.accountTitle}
              </h1>
              <p className="text-muted-foreground text-sm">
                {fr.client.accountHint}
              </p>
            </header>

            <form
              className="border-border bg-card space-y-3 rounded-2xl border p-4 shadow-sm"
              onSubmit={(e) => {
                e.preventDefault();
                const day = profileForm.birthDay
                  ? Number.parseInt(profileForm.birthDay, 10)
                  : null;
                const month = profileForm.birthMonth
                  ? Number.parseInt(profileForm.birthMonth, 10)
                  : null;
                startTransition(async () => {
                  const res = await updateMyProfileAction({
                    firstName: profileForm.firstName.trim(),
                    lastName: profileForm.lastName.trim(),
                    birthDay: day,
                    birthMonth: month,
                  });
                  if (!res.ok) {
                    toast.error(fr.common.error);
                    return;
                  }
                  setMe((prev) =>
                    prev
                      ? {
                          ...prev,
                          firstName: res.customer.firstName,
                          lastName: res.customer.lastName,
                          birthDay: res.customer.birthDay,
                          birthMonth: res.customer.birthMonth,
                        }
                      : prev,
                  );
                  toast.success(fr.client.accountSaved);
                });
              }}
            >
              <div className="space-y-1.5">
                <Label htmlFor="profile-first">{fr.client.firstName}</Label>
                <Input
                  id="profile-first"
                  className="min-h-11"
                  value={profileForm.firstName}
                  onChange={(e) => {
                    setProfileForm((s) => ({
                      ...s,
                      firstName: e.target.value,
                    }));
                  }}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="profile-last">{fr.client.lastName}</Label>
                <Input
                  id="profile-last"
                  className="min-h-11"
                  value={profileForm.lastName}
                  onChange={(e) => {
                    setProfileForm((s) => ({
                      ...s,
                      lastName: e.target.value,
                    }));
                  }}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label>{fr.client.birthday}</Label>
                <div className="grid grid-cols-2 gap-2">
                  <Input
                    className="min-h-11"
                    inputMode="numeric"
                    placeholder="Jour"
                    value={profileForm.birthDay}
                    onChange={(e) => {
                      setProfileForm((s) => ({
                        ...s,
                        birthDay: e.target.value,
                      }));
                    }}
                  />
                  <Input
                    className="min-h-11"
                    inputMode="numeric"
                    placeholder="Mois"
                    value={profileForm.birthMonth}
                    onChange={(e) => {
                      setProfileForm((s) => ({
                        ...s,
                        birthMonth: e.target.value,
                      }));
                    }}
                  />
                </div>
              </div>
              <p className="text-muted-foreground text-xs">
                {fr.client.myNumber}{" "}
                <span className="text-foreground font-mono tabular-nums">
                  {me.customerNumber ?? "—"}
                </span>
              </p>
              <Button
                type="submit"
                className="min-h-11 w-full"
                disabled={pending}
              >
                {fr.client.accountSave}
              </Button>
            </form>

            <section className="space-y-2">
              <h2 className="px-0.5 text-sm font-semibold">
                {fr.client.preferences}
              </h2>
              <ConsentRow
                label={fr.client.loyaltyConsent}
                checked={me.loyaltyConsent}
                disabled={pending}
                onChange={(value) => {
                  updateConsent("loyaltyConsent", value);
                }}
              />
              <ConsentRow
                label={fr.client.marketingConsent}
                checked={me.marketingConsent}
                disabled={pending}
                onChange={(value) => {
                  updateConsent("marketingConsent", value);
                }}
              />
            </section>

            <div className="flex flex-col gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                className="min-h-12 w-full"
                disabled={pending}
                onClick={() => {
                  startTransition(async () => {
                    await logoutCustomerAction();
                    setMe(null);
                    setTab("home");
                    setStep("phone");
                  });
                }}
              >
                <LogOut className="size-4" aria-hidden />
                {fr.client.logout}
              </Button>
              <Button
                type="button"
                variant="ghost"
                className="text-destructive hover:text-destructive min-h-11 w-full"
                disabled={pending}
                onClick={() => {
                  void (async () => {
                    const ok = await confirm({
                      title: fr.client.deleteConfirmTitle,
                      description: fr.client.deleteConfirmDescription,
                      confirmLabel: fr.client.deleteAccount,
                      tone: "danger",
                    });
                    if (!ok) return;
                    startTransition(async () => {
                      await deleteMyAccountAction();
                      setMe(null);
                      setTab("home");
                      setStep("phone");
                    });
                  })();
                }}
              >
                <Trash2 className="size-4" aria-hidden />
                {fr.client.deleteAccount}
              </Button>
            </div>
          </section>
        ) : null}

        <ClientFooterNav
          active={tab}
          onChange={(next) => {
            setTab(next);
            setGiftFor(null);
            setVoucherQrId(null);
            if (next === "vouchers" || next === "home" || next === "loyalty") {
              loadLoyalty();
            }
          }}
          vouchersBadge={activeVouchers.length + incomingGifts.length}
        />
      </main>
    );
  }

  const authStep =
    step === "otp" || step === "signup" || step === "phone" ? step : "phone";

  return (
    <main className={cn(shell, "gap-5")}>
      <header className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <BrandMark name={restaurantName} logoUrl={logoUrl} size="sm" />
          <p className="truncate text-base font-semibold tracking-tight">
            {restaurantName}
          </p>
        </div>
        <Link
          href="/"
          className="text-muted-foreground hover:text-foreground inline-flex min-h-12 items-center text-sm underline-offset-4 hover:underline"
        >
          {fr.client.backHome}
        </Link>
      </header>

      <div className="bg-accent h-1 rounded-full" aria-hidden />

      <div className="space-y-3">
        <AuthSteps step={authStep} />
        <div className="space-y-1">
          <h1 className="text-3xl font-semibold tracking-tight">
            {fr.client.title}
          </h1>
          <p className="text-muted-foreground text-sm leading-relaxed">
            {fr.client.authSubtitle}
          </p>
        </div>
      </div>

      <div className="bg-background text-foreground space-y-5 rounded-3xl p-5 shadow-sm ring-1 ring-border/60">
        {step === "phone" ? (
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              sendOtp();
            }}
          >
            {initialPhone ? (
              <p className="bg-secondary text-secondary-foreground rounded-xl px-3 py-2 text-sm">
                {fr.client.deepLinkHint}
              </p>
            ) : null}
            <div className="space-y-1.5">
              <Label htmlFor="client-phone">{fr.client.phoneLabel}</Label>
              <div className="flex gap-2">
                <span className="bg-secondary text-secondary-foreground flex min-h-12 items-center rounded-md px-3 text-sm font-medium tabular-nums">
                  {fr.client.phonePrefix}
                </span>
                <Input
                  id="client-phone"
                  className="min-h-12 flex-1 text-base"
                  value={phone}
                  onChange={(e) => {
                    setPhone(localCameroonPhone(e.target.value));
                  }}
                  placeholder="6XX XX XX XX"
                  inputMode="tel"
                  autoComplete="tel"
                  required
                />
              </div>
            </div>
            <Button
              type="submit"
              className="bg-accent text-accent-foreground hover:bg-accent/90 min-h-12 w-full rounded-xl text-base disabled:opacity-70"
              disabled={pending || phone.trim().length < 8}
            >
              {fr.client.sendOtp}
            </Button>
          </form>
        ) : null}

        {step === "otp" ? (
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              verifyOtp(code);
            }}
          >
            <div className="space-y-2">
              <Label>{fr.client.otpSentHint}</Label>
              <OtpInput
                value={code}
                onChange={onOtpChange}
                disabled={pending}
              />
            </div>
            <Button
              type="submit"
              className="bg-accent text-accent-foreground hover:bg-accent/90 min-h-12 w-full rounded-xl text-base"
              disabled={pending || code.length !== 6}
            >
              {fr.client.verify}
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="min-h-11"
              disabled={pending}
              onClick={() => {
                setStep("phone");
                setCode("");
                setError(null);
              }}
            >
              {fr.common.back}
            </Button>
          </form>
        ) : null}

        {step === "signup" && isNew ? (
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              completeSignup();
            }}
          >
            <div className="space-y-1.5">
              <Label htmlFor="signup-first">{fr.client.firstName}</Label>
              <Input
                id="signup-first"
                className="min-h-12"
                value={firstName}
                onChange={(e) => {
                  setFirstName(e.target.value);
                }}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="signup-last">{fr.client.lastName}</Label>
              <Input
                id="signup-last"
                className="min-h-12"
                value={lastName}
                onChange={(e) => {
                  setLastName(e.target.value);
                }}
                required
              />
            </div>
            <fieldset className="space-y-1.5">
              <legend className="mb-1.5 text-sm font-medium">
                {fr.client.birthday}
              </legend>
              <div className="flex gap-2">
                <Input
                  className="min-h-12 w-20"
                  placeholder="JJ"
                  value={birthDay}
                  onChange={(e) => {
                    setBirthDay(e.target.value);
                  }}
                  inputMode="numeric"
                  aria-label="Jour"
                />
                <Input
                  className="min-h-12 w-20"
                  placeholder="MM"
                  value={birthMonth}
                  onChange={(e) => {
                    setBirthMonth(e.target.value);
                  }}
                  inputMode="numeric"
                  aria-label="Mois"
                />
              </div>
            </fieldset>
            <ConsentRow
              label={fr.client.loyaltyConsent}
              checked={loyaltyConsent}
              onChange={setLoyaltyConsent}
            />
            <ConsentRow
              label={fr.client.marketingConsent}
              checked={marketingConsent}
              onChange={setMarketingConsent}
            />
            <Button
              type="submit"
              className="bg-accent text-accent-foreground hover:bg-accent/90 min-h-12 w-full rounded-xl text-base"
              disabled={pending}
            >
              {fr.client.continue}
            </Button>
          </form>
        ) : null}

        {error ? (
          <p className="text-destructive text-sm" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </main>
  );
}
