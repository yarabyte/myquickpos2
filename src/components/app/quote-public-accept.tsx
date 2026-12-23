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
  const [form, setForm] = useState(() => ({
    date: new Intl.DateTimeFormat("en-CA", {
      timeZone: "Africa/Douala",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date()),
    slot: "12:00",
    covers: "4",
  }));

  if (done) {
    return (
      <p className="bg-success/10 text-foreground rounded-2xl px-4 py-4 text-sm leading-relaxed">
        {fr.quotePublic.success}
      </p>
    );
  }

  return (
    <form
      className="bg-card space-y-4 rounded-3xl p-5 shadow-sm ring-1 ring-border/60"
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
      <p className="text-base font-semibold">{fr.quotePublic.accept}</p>
      <div className="space-y-1.5">
        <Label htmlFor="accept-date">{fr.quotePublic.acceptDate}</Label>
        <Input
          id="accept-date"
          type="date"
          required
          className="min-h-12 rounded-xl"
          value={form.date}
          onChange={(e) => setForm((s) => ({ ...s, date: e.target.value }))}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="accept-slot">{fr.quotePublic.acceptSlot}</Label>
        <Input
          id="accept-slot"
          required
          className="min-h-12 rounded-xl"
          value={form.slot}
          onChange={(e) => setForm((s) => ({ ...s, slot: e.target.value }))}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="accept-covers">{fr.quotePublic.acceptCovers}</Label>
        <Input
          id="accept-covers"
          inputMode="numeric"
          required
          className="min-h-12 rounded-xl"
          value={form.covers}
          onChange={(e) => setForm((s) => ({ ...s, covers: e.target.value }))}
        />
      </div>
      {error && <p className="text-destructive text-sm">{error}</p>}
      <Button
        type="submit"
        className="bg-accent text-accent-foreground hover:bg-accent/90 min-h-12 w-full rounded-xl text-base"
        disabled={pending}
      >
        {fr.quotePublic.accept}
      </Button>
    </form>
  );
}
