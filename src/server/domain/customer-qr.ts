import { createHmac, timingSafeEqual } from "node:crypto";

const QR_VERSION = 1;
const DEFAULT_TTL_MS = 365 * 24 * 60 * 60 * 1000;

export type CustomerQrPayload = {
  v: number;
  cid: string;
  exp: number;
};

export function signCustomerQr(
  customerId: string,
  secret: string,
  options?: { now?: Date; ttlMs?: number },
): string {
  if (!customerId || !secret) {
    throw new Error("INVALID_QR_INPUT");
  }
  const now = options?.now ?? new Date();
  const ttlMs = options?.ttlMs ?? DEFAULT_TTL_MS;
  const exp = now.getTime() + ttlMs;
  const body = `${QR_VERSION}.${customerId}.${exp}`;
  const sig = createHmac("sha256", secret).update(body).digest("base64url");
  return `mq1.${customerId}.${exp}.${sig}`;
}

export function verifyCustomerQr(
  token: string,
  secret: string,
  now: Date = new Date(),
):
  | { ok: true; customerId: string }
  | { ok: false; reason: "INVALID" | "EXPIRED" } {
  const parts = token.split(".");
  if (parts.length !== 4 || parts[0] !== "mq1") {
    return { ok: false, reason: "INVALID" };
  }
  const [, customerId, expRaw, sig] = parts;
  if (!customerId || !expRaw || !sig) {
    return { ok: false, reason: "INVALID" };
  }
  const exp = Number.parseInt(expRaw, 10);
  if (!Number.isFinite(exp)) {
    return { ok: false, reason: "INVALID" };
  }

  const body = `${QR_VERSION}.${customerId}.${exp}`;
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
  return { ok: true, customerId };
}
