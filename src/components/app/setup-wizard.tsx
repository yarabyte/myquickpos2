"use client";

import { useState, useTransition } from "react";
import {
  completeSetupAction,
  requestSetupOtpAction,
} from "@/app/actions/setup";
import { OtpInput } from "@/components/app/otp-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function SetupWizard() {
  const [pending, startTransition] = useTransition();
  const [otpSent, setOtpSent] = useState(false);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    phone: "",
    code: "",
    adminFirstName: "",
    adminLastName: "",
    adminPin: "",
    name: "",
    primary: "#18181b",
    secondary: "#f4f4f5",
    accent: "#2563eb",
    legalName: "",
    vatRateBps: 1925,
  });

  function patch<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function sendOtp() {
    startTransition(async () => {
      setError(null);
      const result = await requestSetupOtpAction({ phone: form.phone });
      if ("reason" in result && result.reason === "DONE") {
        setError("Installation déjà terminée");
        return;
      }
      if ("status" in result && result.status === 429) {
        setError("Trop de demandes");
        return;
      }
      setOtpSent(true);
    });
  }

  function complete() {
    startTransition(async () => {
      setError(null);
      const result = await completeSetupAction(form);
      if (!result.ok) {
        setError(
          result.reason === "DONE"
            ? "Installation déjà terminée"
            : "Vérification échouée",
        );
        return;
      }
      setCodes(result.recoveryCodes);
    });
  }

  if (codes) {
    return (
      <div className="space-y-4">
        <p className="text-sm font-medium">
          Codes de secours (affichés une seule fois)
        </p>
        <pre className="bg-muted overflow-auto rounded-md p-4 text-xs">
          {codes.join("\n")}
        </pre>
        <a
          className="text-primary text-sm underline"
          href={`data:text/plain;charset=utf-8,${encodeURIComponent(codes.join("\n"))}`}
          download="myquickpos-recovery-codes.txt"
        >
          Télécharger .txt
        </a>
        <Button asChild className="w-full">
          <a href="/login">Aller à la connexion</a>
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <Field
        label="Téléphone admin"
        value={form.phone}
        onChange={(v) => {
          patch("phone", v);
        }}
      />
      {!otpSent ? (
        <Button disabled={pending} onClick={sendOtp} className="w-full">
          Envoyer OTP
        </Button>
      ) : (
        <>
          <OtpInput
            value={form.code}
            onChange={(v) => {
              patch("code", v);
            }}
          />
          <Field
            label="Prénom"
            value={form.adminFirstName}
            onChange={(v) => {
              patch("adminFirstName", v);
            }}
          />
          <Field
            label="Nom"
            value={form.adminLastName}
            onChange={(v) => {
              patch("adminLastName", v);
            }}
          />
          <Field
            label="PIN admin (4 chiffres)"
            value={form.adminPin}
            onChange={(v) => {
              patch("adminPin", v.replace(/\D/g, "").slice(0, 4));
            }}
          />
          <Field
            label="Nom du restaurant"
            value={form.name}
            onChange={(v) => {
              patch("name", v);
            }}
          />
          <div className="grid grid-cols-3 gap-2">
            <ColorField
              label="Primary"
              value={form.primary}
              onChange={(v) => {
                patch("primary", v);
              }}
            />
            <ColorField
              label="Secondary"
              value={form.secondary}
              onChange={(v) => {
                patch("secondary", v);
              }}
            />
            <ColorField
              label="Accent"
              value={form.accent}
              onChange={(v) => {
                patch("accent", v);
              }}
            />
          </div>
          <Field
            label="Raison sociale"
            value={form.legalName}
            onChange={(v) => {
              patch("legalName", v);
            }}
          />
          <Button disabled={pending} onClick={complete} className="w-full">
            Terminer l&apos;installation
          </Button>
        </>
      )}
      {error ? (
        <p className="text-destructive text-sm" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="space-y-1">
      <Label>{label}</Label>
      <Input
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
        }}
      />
    </div>
  );
}

function ColorField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="space-y-1">
      <Label>{label}</Label>
      <Input
        type="color"
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
        }}
      />
    </div>
  );
}
