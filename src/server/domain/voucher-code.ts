import { randomInt } from "node:crypto";

/** Validité d’un bon buffet (jours). */
export const VOUCHER_VALIDITY_DAYS = 30;

/** Délai pour accepter un bon offert (jours). */
export const GIFT_TRANSFER_DAYS = 30;

const ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

export function generateVoucherDisplayCode(): string {
  const chars = Array.from({ length: 8 }, () => {
    const idx = randomInt(ALPHABET.length);
    return ALPHABET[idx] ?? "2";
  });
  return `${chars.slice(0, 4).join("")}-${chars.slice(4).join("")}`;
}

export function normalizeVoucherDisplayCode(raw: string): string | null {
  const compact = raw
    .trim()
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, "");
  if (compact.length !== 8) return null;
  return `${compact.slice(0, 4)}-${compact.slice(4)}`;
}

export type VoucherLookup =
  | { kind: "gift"; value: string }
  | { kind: "code"; value: string }
  | { kind: "token"; value: string };

export function extractVoucherLookup(raw: string): VoucherLookup | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  try {
    const url = new URL(trimmed);
    const parts = url.pathname.split("/").filter(Boolean);
    const giftIdx = parts.findIndex((p) => p === "gift");
    const giftToken = giftIdx >= 0 ? parts[giftIdx + 1] : undefined;
    if (giftToken) {
      return { kind: "gift", value: decodeURIComponent(giftToken) };
    }
  } catch {
    // not a URL
  }

  const code = normalizeVoucherDisplayCode(trimmed);
  if (code) return { kind: "code", value: code };

  if (trimmed.length >= 10 && trimmed.length <= 200) {
    return { kind: "token", value: trimmed };
  }
  return null;
}
