import type { OtpPurpose, PrismaClient } from "@prisma/client";
import { getEnv } from "@/lib/env";
import { normalizePhone } from "@/lib/phone";
import {
  OTP_MAX_REQUESTS_PER_IP_PER_HOUR,
  OTP_MAX_REQUESTS_PER_PHONE_PER_HOUR,
  OTP_RESEND_COOLDOWN_MS,
  OTP_TTL_MS,
  canResendOtp,
  generateOtpCode,
  hashOtp,
  isOtpExpired,
  otpMatches,
  registerOtpAttempt,
} from "@/server/domain/otp";
import { WhatsAppPriority } from "@/server/domain/whatsapp-priority";
import type { WhatsAppSender } from "@/server/services/whatsapp";

export type OtpRequestResult = {
  ok: true;
  /** Always the same shape — never reveals whether the phone exists. */
  retryAfterSeconds: number;
};

export type OtpVerifyResult =
  { ok: true } | { ok: false; reason: "INVALID" | "EXPIRED" | "CONSUMED" };

export class OtpRateLimitError extends Error {
  readonly status = 429;

  constructor(message = "Trop de demandes OTP") {
    super(message);
    this.name = "OtpRateLimitError";
  }
}

async function countRecent(
  db: PrismaClient,
  where: { phone?: string; ip?: string },
  since: Date,
): Promise<number> {
  return db.otpChallenge.count({
    where: {
      createdAt: { gte: since },
      ...(where.phone ? { phone: where.phone } : {}),
      ...(where.ip ? { ip: where.ip } : {}),
    },
  });
}

export async function requestOtp(
  db: PrismaClient,
  sender: WhatsAppSender,
  input: {
    phone: string;
    purpose: OtpPurpose;
    ip: string;
    /** When true, still create challenge even if staff unknown (anti-enum). */
    allowUnknown?: boolean;
    staffMustExist?: boolean;
  },
): Promise<OtpRequestResult> {
  const phone = normalizePhone(input.phone);
  if (!phone) {
    // Neutral response even for bad format to reduce oracle — still rate-limit by IP.
    return { ok: true, retryAfterSeconds: 60 };
  }

  const hourAgo = new Date(Date.now() - 60 * 60 * 1000);
  const [phoneCount, ipCount] = await Promise.all([
    countRecent(db, { phone }, hourAgo),
    countRecent(db, { ip: input.ip }, hourAgo),
  ]);

  if (
    phoneCount >= OTP_MAX_REQUESTS_PER_PHONE_PER_HOUR ||
    ipCount >= OTP_MAX_REQUESTS_PER_IP_PER_HOUR
  ) {
    throw new OtpRateLimitError();
  }

  const latest = await db.otpChallenge.findFirst({
    where: { phone, purpose: input.purpose, consumedAt: null },
    orderBy: { createdAt: "desc" },
  });

  if (latest && !canResendOtp(latest.createdAt, OTP_RESEND_COOLDOWN_MS)) {
    const retryAfterSeconds = Math.ceil(
      (OTP_RESEND_COOLDOWN_MS - (Date.now() - latest.createdAt.getTime())) /
        1000,
    );
    return { ok: true, retryAfterSeconds: Math.max(retryAfterSeconds, 1) };
  }

  // Staff login: WhatsApp only if the number is an active staff account.
  // Response shape stays identical (anti-enumeration) whether or not we send.
  let shouldSend = true;
  if (input.staffMustExist) {
    const staff = await db.user.findFirst({
      where: {
        phone,
        isActive: true,
        deletedAt: null,
        role: { in: ["WAITER", "CASHIER", "MANAGER", "ADMIN"] },
      },
      select: { id: true },
    });
    shouldSend = Boolean(staff);
  }

  const code = generateOtpCode();
  const pepper = getEnv().OTP_PEPPER;
  const codeHash = hashOtp(code, pepper);
  const expiresAt = new Date(Date.now() + OTP_TTL_MS);

  // Always persist a challenge (rate-limit + identical control flow).
  await db.otpChallenge.create({
    data: {
      phone,
      codeHash,
      purpose: input.purpose,
      expiresAt,
      ip: input.ip,
    },
  });

  if (shouldSend) {
    await sender.enqueue({
      phone,
      body: `MyQuickPOS : votre code est ${code}. Valable 5 minutes.`,
      priority: WhatsAppPriority.OTP,
      templateKey: "otp",
      variables: { code },
    });
  }

  return { ok: true, retryAfterSeconds: 60 };
}

export async function verifyOtp(
  db: PrismaClient,
  input: {
    phone: string;
    code: string;
    purpose: OtpPurpose;
  },
): Promise<OtpVerifyResult> {
  const phone = normalizePhone(input.phone);
  if (!phone || !/^\d{6}$/.test(input.code)) {
    return { ok: false, reason: "INVALID" };
  }

  const challenge = await db.otpChallenge.findFirst({
    where: { phone, purpose: input.purpose },
    orderBy: { createdAt: "desc" },
  });

  if (!challenge || challenge.consumedAt) {
    return { ok: false, reason: "CONSUMED" };
  }

  if (isOtpExpired(challenge.createdAt) || challenge.expiresAt < new Date()) {
    return { ok: false, reason: "EXPIRED" };
  }

  if (challenge.attempts >= 3) {
    return { ok: false, reason: "CONSUMED" };
  }

  const pepper = getEnv().OTP_PEPPER;
  if (!otpMatches(input.code, challenge.codeHash, pepper)) {
    const { attempts, invalidated } = registerOtpAttempt(challenge.attempts);
    await db.otpChallenge.update({
      where: { id: challenge.id },
      data: invalidated ? { attempts, consumedAt: new Date() } : { attempts },
    });
    return { ok: false, reason: "INVALID" };
  }

  await db.otpChallenge.update({
    where: { id: challenge.id },
    data: { consumedAt: new Date() },
  });

  return { ok: true };
}
