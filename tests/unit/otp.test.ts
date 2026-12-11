import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  generateOtpCode,
  hashOtp,
  otpMatches,
  OTP_MAX_ATTEMPTS,
  OTP_RESEND_COOLDOWN_MS,
  OTP_TTL_MS,
  canResendOtp,
  isOtpExpired,
  registerOtpAttempt,
} from "@/server/domain/otp";

describe("domaine OTP", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-09T12:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("génère un code à 6 chiffres", () => {
    const code = generateOtpCode();
    expect(code).toMatch(/^\d{6}$/);
  });

  it("hash de façon déterministe avec pepper", () => {
    const a = hashOtp("123456", "pepper-a");
    const b = hashOtp("123456", "pepper-a");
    const c = hashOtp("123456", "pepper-b");
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a).not.toBe("123456");
  });

  it("compare en temps constant (match / mismatch)", () => {
    const pepper = "x".repeat(32);
    const hash = hashOtp("654321", pepper);
    expect(otpMatches("654321", hash, pepper)).toBe(true);
    expect(otpMatches("000000", hash, pepper)).toBe(false);
  });

  it("expire après TTL 5 min", () => {
    const createdAt = new Date();
    expect(isOtpExpired(createdAt, OTP_TTL_MS)).toBe(false);
    vi.advanceTimersByTime(OTP_TTL_MS + 1);
    expect(isOtpExpired(createdAt, OTP_TTL_MS)).toBe(true);
  });

  it("autorise le renvoi après 60 s seulement", () => {
    const lastSentAt = new Date();
    expect(canResendOtp(lastSentAt, OTP_RESEND_COOLDOWN_MS)).toBe(false);
    vi.advanceTimersByTime(OTP_RESEND_COOLDOWN_MS);
    expect(canResendOtp(lastSentAt, OTP_RESEND_COOLDOWN_MS)).toBe(true);
  });

  it("invalide après 3 essais", () => {
    expect(registerOtpAttempt(0).invalidated).toBe(false);
    expect(registerOtpAttempt(1).invalidated).toBe(false);
    const third = registerOtpAttempt(2);
    expect(third.attempts).toBe(OTP_MAX_ATTEMPTS);
    expect(third.invalidated).toBe(true);
  });
});
