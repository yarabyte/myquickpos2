"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { pairDeviceAction } from "@/app/actions/devices";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { storePrintAgentToken } from "@/lib/print-agent-client";

export function PairDeviceForm({ initialCode }: { initialCode: string }) {
  const router = useRouter();
  const [code, setCode] = useState(initialCode);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        startTransition(async () => {
          setError(null);
          const result = await pairDeviceAction({ code });
          if (!result.ok) {
            setError("Code invalide ou expiré");
            return;
          }
          if ("deviceToken" in result && result.deviceToken) {
            await storePrintAgentToken(result.deviceToken);
          }
          router.push("/login");
        });
      }}
    >
      <div className="space-y-1">
        <Label htmlFor="code">Code d&apos;appairage</Label>
        <Input
          id="code"
          value={code}
          onChange={(e) => {
            setCode(e.target.value);
          }}
        />
      </div>
      <Button
        type="submit"
        disabled={pending || code.length < 10}
        className="w-full"
      >
        Appairer
      </Button>
      {error ? (
        <p className="text-destructive text-sm" role="alert">
          {error}
        </p>
      ) : null}
    </form>
  );
}
