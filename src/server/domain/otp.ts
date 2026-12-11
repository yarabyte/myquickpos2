import { createHash, randomInt, timingSafeEqual } from "node:crypto";

export const OTP_TTL_MS = 5 * 60 * 1000;
export const OTP_RESEND_COOLDOWN_MS = 60 * 1000;
export const OTP_MAX_ATTEMPTS = 3;
export const OTP_MAX_REQUESTS_PER_PHONE_PER_HOUR = 5;
export const OTP_MAX_REQUESTS_PER_IP_PER_HOUR = 20;

export function generateOtpCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

export function hashOtp(code: string, pepper: string): string {
  return createHash("sha256").update(`${pepper}:${code}`).digest("hex");
}

export function otpMatches(
  code: string,
  codeHash: string,
  pepper: string,
): boolean {
  const computed = Buffer.from(hashOtp(code, pepper), "utf8");
  const expected = Buffer.from(codeHash, "utf8");
  if (computed.length !== expected.length) {
    return false;
  }
  return timingSafeEqual(computed, expected);
}

export function isOtpExpired(
  createdAt: Date,
  ttlMs: number = OTP_TTL_MS,
  now: Date = new Date(),
): boolean {
  return now.getTime() - createdAt.getTime() > ttlMs;
}

export function canResendOtp(
  lastSentAt: Date,
  cooldownMs: number = OTP_RESEND_COOLDOWN_MS,
  now: Date = new Date(),
): boolean {
  return now.getTime() - lastSentAt.getTime() >= cooldownMs;
}

export function registerOtpAttempt(currentAttempts: number): {
  attempts: number;
  invalidated: boolean;
} {
  const attempts = currentAttempts + 1;
  return {
    attempts,
    invalidated: attempts >= OTP_MAX_ATTEMPTS,
  };
}
