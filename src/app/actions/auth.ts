"use server";

import { cookies } from "next/headers";
import { z } from "zod";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { normalizePhone } from "@/lib/phone";
import {
  buildActionContext,
  createSessionForUser,
  destroySession,
  getRequestIp,
} from "@/lib/session";
import {
  OtpRateLimitError,
  requestOtp,
  verifyOtp,
} from "@/server/services/otp";
import { consumeRecoveryCode } from "@/server/services/recovery";
import { StubWhatsAppSender } from "@/server/services/whatsapp";

const sender = new StubWhatsAppSender(prisma);

const phoneSchema = z
  .object({
    phone: z.string().min(3).max(20),
  })
  .strict();

const verifySchema = z
  .object({
    phone: z.string().min(3).max(20),
    code: z.string().regex(/^\d{6}$/),
  })
  .strict();

const recoverySchema = z
  .object({
    phone: z.string().min(3).max(20),
    code: z.string().min(8).max(32),
  })
  .strict();

export async function requestStaffOtpAction(raw: unknown) {
  const parsed = phoneSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: true as const, retryAfterSeconds: 60 };
  }
  const ip = (await getRequestIp()) ?? "0.0.0.0";
  try {
    return await requestOtp(prisma, sender, {
      phone: parsed.data.phone,
      purpose: "STAFF_LOGIN",
      ip,
      staffMustExist: true,
    });
  } catch (error) {
    if (error instanceof OtpRateLimitError) {
      return { ok: false as const, status: 429 as const };
    }
    throw error;
  }
}

export async function verifyStaffOtpAction(raw: unknown) {
  const parsed = verifySchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false as const, reason: "INVALID" as const };
  }

  const result = await verifyOtp(prisma, {
    phone: parsed.data.phone,
    code: parsed.data.code,
    purpose: "STAFF_LOGIN",
  });

  if (!result.ok) {
    await audit({
      ip: await getRequestIp(),
      action: "auth.otp_fail",
      reason: result.reason,
    });
    return { ok: false as const, reason: result.reason };
  }

  const phone = normalizePhone(parsed.data.phone);
  const user = phone
    ? await prisma.user.findFirst({
        where: {
          phone,
          isActive: true,
          deletedAt: null,
          role: { in: ["WAITER", "CASHIER", "MANAGER", "ADMIN"] },
        },
      })
    : null;

  if (!user) {
    // Same as bad OTP — anti-enumeration
    return { ok: false as const, reason: "INVALID" as const };
  }

  await createSessionForUser(user.id);
  await audit({
    actorId: user.id,
    ip: await getRequestIp(),
    action: "auth.login_otp",
    entityType: "User",
    entityId: user.id,
  });

  return {
    ok: true as const,
    role: user.role,
    redirectTo: roleHome(user.role),
  };
}

export async function verifyRecoveryCodeAction(raw: unknown) {
  const parsed = recoverySchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false as const };
  }
  const phone = normalizePhone(parsed.data.phone);
  if (!phone) return { ok: false as const };

  const result = await consumeRecoveryCode(prisma, {
    phone,
    code: parsed.data.code.trim().toUpperCase(),
    ip: await getRequestIp(),
  });
  if (!result.ok) return { ok: false as const };

  await createSessionForUser(result.userId);
  return { ok: true as const, redirectTo: "/admin" };
}

export async function logoutAction() {
  const ctx = await buildActionContext();
  await destroySession();
  if (ctx) {
    await audit({
      actorId: ctx.user.id,
      ip: ctx.ip,
      action: "auth.logout",
    });
  }
  return { ok: true as const };
}

function roleHome(role: string): string {
  switch (role) {
    case "ADMIN":
    case "MANAGER":
      return "/admin";
    case "CASHIER":
      return "/caisse";
    case "WAITER":
      return "/salle";
    default:
      return "/";
  }
}

export async function setDeviceCookie(token: string) {
  const jar = await cookies();
  jar.set("mq_device", token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
}
