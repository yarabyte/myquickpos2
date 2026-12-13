"use client";

import {
  CheckCircle2,
  ImagePlus,
  Palette,
  Building2,
  Receipt,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { updateBrandingAction, uploadLogoAction } from "@/app/actions/settings";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fr } from "@/i18n/fr";
import { cn } from "@/lib/utils";
import {
  contrastRatio,
  meetsWcagAa,
  pickForeground,
} from "@/server/domain/branding";

type Props = {
  initial: {
    name: string;
    logoUrl: string | null;
    primary: string;
    secondary: string;
    accent: string;
    legalName: string;
    niu: string;
    rccm: string;
    address: string;
    phone: string;
    taxRegime: string;
    vatRateBps: number;
    receiptFooter: string;
  };
};

const COLOR_FIELDS = [
  { key: "primary" as const, label: fr.settings.primary },
  { key: "secondary" as const, label: fr.settings.secondary },
  { key: "accent" as const, label: fr.settings.accent },
];

function bpsToPercent(bps: number): string {
  return (bps / 100).toFixed(2).replace(".", ",");
}

function percentToBps(raw: string): number {
  const n = Number.parseFloat(raw.replace(",", "."));
  if (!Number.isFinite(n)) return 1925;
  return Math.round(n * 100);
}

const MAX_LOGO_BYTES = 1024 * 1024;
const LOGO_TYPES = new Set(["image/png", "image/webp", "image/svg+xml"]);

async function fileToBase64(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

export function BrandingForm({ initial }: Props) {
  const router = useRouter();
  const [form, setForm] = useState(initial);
  const [vatDisplay, setVatDisplay] = useState(
    bpsToPercent(initial.vatRateBps),
  );
  const [pending, startTransition] = useTransition();
  const [logoUrl, setLogoUrl] = useState(initial.logoUrl);
  const [logoPending, setLogoPending] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  async function onLogoSelected(file: File | undefined) {
    if (!file) return;
    if (
      file.size > MAX_LOGO_BYTES ||
      (file.type && !LOGO_TYPES.has(file.type))
    ) {
      toast.error(fr.settings.logoInvalid);
      return;
    }
    setLogoPending(true);
    try {
      const dataBase64 = await fileToBase64(file);
      const saved = await uploadLogoAction({ dataBase64 });
      setLogoUrl(saved.logoUrl ?? null);
      toast.success(fr.settings.logoSaved);
      router.refresh();
    } catch {
      toast.error(fr.settings.logoError);
    } finally {
      setLogoPending(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  const previewFg = pickForeground(form.primary);
  const accentFg = pickForeground(form.accent);
  const contrast = useMemo(
    () => contrastRatio(previewFg, form.primary),
    [previewFg, form.primary],
  );
  const contrastOk = meetsWcagAa(previewFg, form.primary);

  return (
    <form
      className="space-y-6"
      onSubmit={(event) => {
        event.preventDefault();
        startTransition(async () => {
          try {
            await updateBrandingAction({
              name: form.name.trim(),
              primary: form.primary,
              secondary: form.secondary,
              accent: form.accent,
              vatRateBps: percentToBps(vatDisplay),
              ...(form.legalName.trim()
                ? { legalName: form.legalName.trim() }
                : { legalName: "" }),
              ...(form.niu.trim() ? { niu: form.niu.trim() } : { niu: "" }),
              ...(form.rccm.trim() ? { rccm: form.rccm.trim() } : { rccm: "" }),
              ...(form.address.trim()
                ? { address: form.address.trim() }
                : { address: "" }),
              ...(form.phone.trim()
                ? { phone: form.phone.trim() }
                : { phone: "" }),
              ...(form.taxRegime.trim()
                ? { taxRegime: form.taxRegime.trim() }
                : { taxRegime: "" }),
              ...(form.receiptFooter.trim()
                ? { receiptFooter: form.receiptFooter.trim() }
                : { receiptFooter: "" }),
            });
            toast.success(fr.settings.saved);
            router.refresh();
          } catch {
            toast.error(fr.settings.saveError);
          }
        });
      }}
    >
      <section className="border-border space-y-4 rounded-xl border p-4">
        <div className="flex items-start gap-3">
          <div className="bg-muted flex size-9 shrink-0 items-center justify-center rounded-full">
            <Palette className="size-4" aria-hidden />
          </div>
          <div>
            <h2 className="text-sm font-semibold">
              {fr.settings.identityTitle}
            </h2>
            <p className="text-muted-foreground text-xs">
              {fr.settings.identityHint}
            </p>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="settings-logo">{fr.settings.logo}</Label>
          <p className="text-muted-foreground text-xs">
            {fr.settings.logoHint}
          </p>
          <div className="flex items-center gap-3">
            <div className="bg-muted flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border">
              {logoUrl ? (
                // Logo local /uploads — <img> volontaire (pas next/image, SVG possible).
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={logoUrl}
                  alt={form.name || fr.settings.logo}
                  className="max-h-16 max-w-16 object-contain"
                />
              ) : (
                <ImagePlus
                  className="text-muted-foreground size-5"
                  aria-hidden
                />
              )}
            </div>
            <div className="space-y-1.5">
              <Input
                ref={fileInputRef}
                id="settings-logo"
                type="file"
                accept="image/png,image/webp,image/svg+xml,.png,.webp,.svg"
                disabled={logoPending}
                onChange={(event) => {
                  void onLogoSelected(event.target.files?.[0]);
                }}
              />
              <p className="text-muted-foreground text-xs">
                {fr.settings.logoUpload}
              </p>
            </div>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="settings-name">{fr.settings.restaurantName}</Label>
          <Input
            id="settings-name"
            value={form.name}
            onChange={(e) => {
              setForm((f) => ({ ...f, name: e.target.value }));
            }}
            required
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          {COLOR_FIELDS.map(({ key, label }) => (
            <div key={key} className="space-y-1.5">
              <Label htmlFor={`color-${key}`}>{label}</Label>
              <div className="flex items-center gap-2">
                <Input
                  id={`color-${key}`}
                  type="color"
                  className="h-10 w-14 cursor-pointer p-1"
                  value={form[key]}
                  onChange={(e) => {
                    setForm((f) => ({ ...f, [key]: e.target.value }));
                  }}
                />
                <Input
                  aria-label={label}
                  className="font-mono text-xs uppercase"
                  value={form[key]}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (/^#[0-9a-fA-F]{0,6}$/.test(v)) {
                      setForm((f) => ({ ...f, [key]: v }));
                    }
                  }}
                  onBlur={() => {
                    if (!/^#[0-9a-fA-F]{6}$/.test(form[key])) {
                      setForm((f) => ({ ...f, [key]: initial[key] }));
                    }
                  }}
                />
              </div>
            </div>
          ))}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div
            className="rounded-lg p-4 text-sm shadow-sm"
            style={{ background: form.primary, color: previewFg }}
          >
            <p className="text-xs opacity-80">{fr.settings.previewPrimary}</p>
            <p className="mt-1 font-semibold">{form.name || "MyQuickPOS"}</p>
          </div>
          <div
            className="rounded-lg border p-4 text-sm"
            style={{
              background: form.secondary,
              color: pickForeground(form.secondary),
              borderColor: form.accent,
            }}
          >
            <span
              className="inline-flex rounded-md px-2.5 py-1 text-xs font-medium"
              style={{ background: form.accent, color: accentFg }}
            >
              {fr.settings.previewAccent}
            </span>
            <p className="mt-2 text-xs opacity-70">{fr.settings.preview}</p>
          </div>
        </div>

        <p
          className={cn(
            "flex items-center gap-2 text-xs",
            contrastOk
              ? "text-emerald-700 dark:text-emerald-400"
              : "text-destructive",
          )}
          role="status"
        >
          {contrastOk ? (
            <CheckCircle2 className="size-3.5 shrink-0" aria-hidden />
          ) : null}
          {contrastOk
            ? `${fr.settings.contrastOk} (${contrast.toFixed(1)}:1)`
            : fr.settings.contrastBad}
        </p>
      </section>

      <section className="border-border space-y-4 rounded-xl border p-4">
        <div className="flex items-start gap-3">
          <div className="bg-muted flex size-9 shrink-0 items-center justify-center rounded-full">
            <Building2 className="size-4" aria-hidden />
          </div>
          <div>
            <h2 className="text-sm font-semibold">
              {fr.settings.companyTitle}
            </h2>
            <p className="text-muted-foreground text-xs">
              {fr.settings.companyHint}
            </p>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="legalName">{fr.settings.legalName}</Label>
            <Input
              id="legalName"
              value={form.legalName}
              onChange={(e) => {
                setForm((f) => ({ ...f, legalName: e.target.value }));
              }}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="niu">{fr.settings.niu}</Label>
            <Input
              id="niu"
              value={form.niu}
              onChange={(e) => {
                setForm((f) => ({ ...f, niu: e.target.value }));
              }}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rccm">{fr.settings.rccm}</Label>
            <Input
              id="rccm"
              value={form.rccm}
              onChange={(e) => {
                setForm((f) => ({ ...f, rccm: e.target.value }));
              }}
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="address">{fr.settings.address}</Label>
            <Input
              id="address"
              value={form.address}
              onChange={(e) => {
                setForm((f) => ({ ...f, address: e.target.value }));
              }}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="phone">{fr.settings.phone}</Label>
            <Input
              id="phone"
              value={form.phone}
              onChange={(e) => {
                setForm((f) => ({ ...f, phone: e.target.value }));
              }}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="taxRegime">{fr.settings.taxRegime}</Label>
            <Input
              id="taxRegime"
              value={form.taxRegime}
              onChange={(e) => {
                setForm((f) => ({ ...f, taxRegime: e.target.value }));
              }}
            />
          </div>
        </div>
      </section>

      <section className="border-border space-y-4 rounded-xl border p-4">
        <div className="flex items-start gap-3">
          <div className="bg-muted flex size-9 shrink-0 items-center justify-center rounded-full">
            <Receipt className="size-4" aria-hidden />
          </div>
          <div>
            <h2 className="text-sm font-semibold">{fr.settings.fiscalTitle}</h2>
            <p className="text-muted-foreground text-xs">
              {fr.settings.vatRateHint}
            </p>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="vatRate">{fr.settings.vatRate}</Label>
            <Input
              id="vatRate"
              inputMode="decimal"
              value={vatDisplay}
              onChange={(e) => {
                setVatDisplay(e.target.value);
              }}
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="receiptFooter">{fr.settings.receiptFooter}</Label>
            <textarea
              id="receiptFooter"
              className="border-input bg-background min-h-20 w-full rounded-md border px-3 py-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
              value={form.receiptFooter}
              onChange={(e) => {
                setForm((f) => ({ ...f, receiptFooter: e.target.value }));
              }}
            />
          </div>
        </div>
      </section>

      <div className="flex justify-end">
        <Button
          type="submit"
          disabled={pending || !contrastOk || !form.name.trim()}
        >
          {fr.common.save}
        </Button>
      </div>
    </form>
  );
}
