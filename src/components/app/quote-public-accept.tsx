"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fr } from "@/i18n/fr";

export function QuotePublicAccept({ token }: { token: string }) {
  const [pending, startTransition] = useTransition();
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    date: new Date().toISOString().slice(0, 10),
    slot: "12:00",
    covers: "4",
  });

  if (done) {
    return <p className="text-sm">{fr.quotePublic.success}</p>;
  }

  return (
    <form
      className="border-border space-y-3 rounded-lg border p-4"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        startTransition(async () => {
          const res = await fetch("/api/quotes/public", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              token,
              date: form.date,
              slot: form.slot,
              covers: Number.parseInt(form.covers, 10) || 1,
            }),
          });
          if (res.ok) {
            setDone(true);
            return;
          }
          if (res.status === 429) {
            setError("Trop de tentatives. Réessayez plus tard.");
            return;
          }
          const body = (await res.json().catch(() => null)) as {
            error?: string;
          } | null;
          if (body?.error === "QUOTE_EXPIRED") {
            setError(fr.quotePublic.expired);
          } else {
            setError(fr.quotePublic.invalid);
          }
        });
      }}
    >
      <p className="text-sm font-medium">{fr.quotePublic.accept}</p>
      <div className="space-y-1">
        <Label htmlFor="accept-date">{fr.quotePublic.acceptDate}</Label>
        <Input
          id="accept-date"
          type="date"
          required
          value={form.date}
          onChange={(e) => setForm((s) => ({ ...s, date: e.target.value }))}
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="accept-slot">{fr.quotePublic.acceptSlot}</Label>
        <Input
          id="accept-slot"
          required
          value={form.slot}
          onChange={(e) => setForm((s) => ({ ...s, slot: e.target.value }))}
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="accept-covers">{fr.quotePublic.acceptCovers}</Label>
        <Input
          id="accept-covers"
          inputMode="numeric"
          required
          value={form.covers}
          onChange={(e) => setForm((s) => ({ ...s, covers: e.target.value }))}
        />
      </div>
      {error && <p className="text-destructive text-sm">{error}</p>}
      <Button type="submit" className="w-full" disabled={pending}>
        {fr.quotePublic.accept}
      </Button>
    </form>
  );
}
