import { createHmac, timingSafeEqual } from "node:crypto";

const VERSION = 1;

/**
 * Signed, expiring read-only quote consultation token.
 * Format: mq-q1.<quoteId>.<expMs>.<sig>
 */
export function signQuoteLink(
  quoteId: string,
  secret: string,
  options?: { now?: Date; ttlMs?: number },
): string {
  if (!quoteId || !secret) {
    throw new Error("INVALID_QUOTE_LINK_INPUT");
  }
  const now = options?.now ?? new Date();
  const ttlMs = options?.ttlMs ?? 30 * 24 * 60 * 60 * 1000;
  const exp = now.getTime() + ttlMs;
  const body = `${VERSION}.${quoteId}.${exp}`;
  const sig = createHmac("sha256", secret).update(body).digest("base64url");
  return `mq-q1.${quoteId}.${exp}.${sig}`;
}

export function verifyQuoteLink(
  token: string,
  secret: string,
  now: Date = new Date(),
):
  { ok: true; quoteId: string } | { ok: false; reason: "INVALID" | "EXPIRED" } {
  const parts = token.split(".");
  if (parts.length !== 4 || parts[0] !== "mq-q1") {
    return { ok: false, reason: "INVALID" };
  }
  const [, quoteId, expRaw, sig] = parts;
  if (!quoteId || !expRaw || !sig) {
    return { ok: false, reason: "INVALID" };
  }
  const exp = Number.parseInt(expRaw, 10);
  if (!Number.isFinite(exp)) {
    return { ok: false, reason: "INVALID" };
  }
  const body = `${VERSION}.${quoteId}.${exp}`;
  const expected = createHmac("sha256", secret)
    .update(body)
    .digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return { ok: false, reason: "INVALID" };
  }
  if (now.getTime() > exp) {
    return { ok: false, reason: "EXPIRED" };
  }
  return { ok: true, quoteId };
}
