"use client";

import { Delete } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { fr } from "@/i18n/fr";

type PinPadProps = {
  value: string;
  onChange: (value: string) => void;
  maxLength?: number;
  disabled?: boolean;
  className?: string;
};

const KEYS = [
  "1",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "",
  "0",
  "del",
] as const;

export function PinPad({
  value,
  onChange,
  maxLength = 4,
  disabled = false,
  className,
}: PinPadProps) {
  function press(key: (typeof KEYS)[number]) {
    if (disabled) return;
    if (key === "") return;
    if (key === "del") {
      onChange(value.slice(0, -1));
      return;
    }
    if (value.length >= maxLength) return;
    onChange(`${value}${key}`);
  }

  return (
    <div className={cn("mx-auto w-full max-w-xs", className)}>
      <div
        className="mb-4 flex justify-center gap-2 landscape:mb-2"
        aria-live="polite"
        aria-label={`PIN, ${value.length} chiffres saisis`}
      >
        {Array.from({ length: maxLength }).map((_, i) => (
          <span
            key={i}
            className={cn(
              "size-3 rounded-full border border-border",
              i < value.length ? "bg-foreground" : "bg-transparent",
            )}
          />
        ))}
      </div>
      <div className="grid grid-cols-3 gap-3 landscape:gap-2">
        {KEYS.map((key, index) => {
          if (key === "") {
            return <span key={`empty-${index}`} />;
          }
          return (
            <Button
              key={key}
              type="button"
              variant="secondary"
              disabled={disabled}
              className="h-16 min-h-16 text-2xl tabular-nums landscape:h-12 landscape:min-h-12 landscape:text-xl"
              onClick={() => {
                press(key);
              }}
              aria-label={key === "del" ? fr.pin.clear : key}
            >
              {key === "del" ? <Delete className="size-6" /> : key}
            </Button>
          );
        })}
      </div>
    </div>
  );
}
