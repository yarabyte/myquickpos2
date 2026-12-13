"use server";

import { z } from "zod";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { normalizePhone } from "@/lib/phone";
import { rateLimit } from "@/lib/rate-limit";
import {
  createSessionForUser,
  destroySession,
  getRequestIp,
  getSessionUser,
} from "@/lib/session";
import { signCustomerQr } from "@/server/domain/customer-qr";
import {
  OtpRateLimitError,
  requestOtp,
  verifyOtp,
} from "@/server/services/otp";
import {
  anonymizeCustomer,
  buildCustomerQrToken,
  createCustomerWithUser,
  updateConsents,
  updateCustomerSelfProfile,
} from "@/server/services/customers";
import { consumeCustomerActivationToken } from "@/server/services/customer-activation-token";
import { QueuedWhatsAppSender } from "@/server/services/whatsapp";

const sender = new QueuedWhatsAppSender(prisma);

const phoneSchema = z.object({ phone: z.string().min(3).max(20) }).strict();

const verifySchema = z
  .object({
    phone: z.string().min(3).max(20),
    code: z.string().regex(/^\d{6}$/),
  })
  .strict();

const signupSchema = z
  .object({
    phone: z.string().min(3).max(20),
    code: z.string().regex(/^\d{6}$/),
    firstName: z.string().min(1).max(60),
    lastName: z.string().min(1).max(60),
    birthDay: z.number().int().min(1).max(31).optional(),
    birthMonth: z.number().int().min(1).max(12).optional(),
    loyaltyConsent: z.boolean(),
    marketingConsent: z.boolean(),
  })
  .strict();

export async function requestCustomerOtpAction(raw: unknown) {
  const parsed = phoneSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: true as const, retryAfterSeconds: 60 };
  }
  const ip = (await getRequestIp()) ?? "0.0.0.0";
  try {
    const phone = normalizePhone(parsed.data.phone);
    const existing = phone
      ? await prisma.customer.findFirst({
          where: { phone, anonymizedAt: null },
        })
      : null;
    return await requestOtp(prisma, sender, {
      phone: parsed.data.phone,
      purpose: existing ? "CUSTOMER_LOGIN" : "CUSTOMER_SIGNUP",
      ip,
      allowUnknown: true,
    });
  } catch (error) {
    if (error instanceof OtpRateLimitError) {
      return { ok: false as const, status: 429 as const };
    }
    throw error;
  }
}

export async function verifyCustomerLoginAction(raw: unknown) {
  const parsed = verifySchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false as const, reason: "INVALID" as const };
  }

  const login = await verifyOtp(prisma, {
    phone: parsed.data.phone,
    code: parsed.data.code,
    purpose: "CUSTOMER_LOGIN",
  });
  if (!login.ok) {
    return { ok: false as const, reason: login.reason };
  }

  const phone = normalizePhone(parsed.data.phone);
  if (!phone) {
    return { ok: false as const, reason: "INVALID" as const };
  }
  const customer = await prisma.customer.findFirst({
    where: {
      phone,
      anonymizedAt: null,
      deletedAt: null,
      userId: { not: null },
    },
  });
  if (!customer?.userId) {
    return { ok: false as const, reason: "INVALID" as const };
  }

  await createSessionForUser(customer.userId, { customer: true });
  await audit({
    actorId: customer.userId,
    ip: await getRequestIp(),
    action: "auth.customer_login",
  });
  return { ok: true as const, customerId: customer.id };
}

export async function completeCustomerSignupAction(raw: unknown) {
  const parsed = signupSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false as const, reason: "BAD_REQUEST" as const };
  }

  const otp = await verifyOtp(prisma, {
    phone: parsed.data.phone,
    code: parsed.data.code,
    purpose: "CUSTOMER_SIGNUP",
  });
  if (!otp.ok) {
    return { ok: false as const, reason: otp.reason };
  }

  try {
    const created = await createCustomerWithUser(prisma, {
      phone: parsed.data.phone,
      firstName: parsed.data.firstName,
      lastName: parsed.data.lastName,
      ...(parsed.data.birthDay !== undefined
        ? { birthDay: parsed.data.birthDay }
        : {}),
      ...(parsed.data.birthMonth !== undefined
        ? { birthMonth: parsed.data.birthMonth }
        : {}),
      loyaltyConsent: parsed.data.loyaltyConsent,
      marketingConsent: parsed.data.marketingConsent,
      source: "SELF_SIGNUP",
    });
    await createSessionForUser(created.user.id, { customer: true });
    const qrToken = buildCustomerQrToken(created.customer.id);
    await audit({
      actorId: created.user.id,
      ip: await getRequestIp(),
      action: "customer.signup",
      entityType: "Customer",
      entityId: created.customer.id,
    });
    return {
      ok: true as const,
      customerId: created.customer.id,
      customerNumber: created.customer.customerNumber,
      qrToken,
    };
  } catch (error) {
    if (error instanceof Error && error.message === "PHONE_TAKEN") {
      return { ok: false as const, reason: "PHONE_TAKEN" as const };
    }
    throw error;
  }
}

const activationTokenSchema = z
  .object({
    token: z
      .string()
      .min(40)
      .max(80)
      .regex(/^[A-Za-z0-9_-]+$/),
  })
  .strict();

export async function activateCustomerByLinkAction(raw: unknown) {
  const parsed = activationTokenSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false as const, reason: "INVALID" as const };
  }

  const ip = (await getRequestIp()) ?? "0.0.0.0";
  try {
    await rateLimit(`customer-activate:${ip}`, 20, 3600);
  } catch {
    return { ok: false as const, reason: "RATE_LIMIT" as const };
  }

  const consumed = await consumeCustomerActivationToken(
    prisma,
    parsed.data.token,
  );
  if (!consumed) {
    return { ok: false as const, reason: "INVALID" as const };
  }

  await createSessionForUser(consumed.userId, { customer: true });
  await audit({
    actorId: consumed.userId,
    ip,
    action: "customer.activate_link",
    entityType: "Customer",
    entityId: consumed.customerId,
  });
  return { ok: true as const };
}

export async function getCustomerMeAction() {
  const user = await getSessionUser();
  if (!user || user.role !== "CUSTOMER") {
    return { ok: false as const, reason: "UNAUTHORIZED" as const };
  }
  const customer = await prisma.customer.findFirst({
    where: { userId: user.id, anonymizedAt: null },
  });
  if (!customer) {
    return { ok: false as const, reason: "UNAUTHORIZED" as const };
  }
  return {
    ok: true as const,
    customer: {
      id: customer.id,
      customerNumber: customer.customerNumber,
      firstName: customer.firstName,
      lastName: customer.lastName,
      birthDay: customer.birthDay,
      birthMonth: customer.birthMonth,
      loyaltyConsent: Boolean(customer.loyaltyConsentAt),
      marketingConsent: Boolean(customer.marketingConsentAt),
      qrToken: signCustomerQr(customer.id, getEnv().AUTH_SECRET),
    },
  };
}

export async function updateMyProfileAction(raw: unknown) {
  const schema = z
    .object({
      firstName: z.string().min(1).max(60),
      lastName: z.string().min(1).max(60),
      birthDay: z.number().int().min(1).max(31).nullable().optional(),
      birthMonth: z.number().int().min(1).max(12).nullable().optional(),
    })
    .strict();
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false as const, reason: "BAD_REQUEST" as const };
  }
  const user = await getSessionUser();
  if (!user || user.role !== "CUSTOMER") {
    return { ok: false as const, reason: "UNAUTHORIZED" as const };
  }
  const customer = await prisma.customer.findFirst({
    where: { userId: user.id, anonymizedAt: null },
  });
  if (!customer) {
    return { ok: false as const, reason: "UNAUTHORIZED" as const };
  }
  try {
    const updated = await updateCustomerSelfProfile(prisma, {
      customerId: customer.id,
      firstName: parsed.data.firstName,
      lastName: parsed.data.lastName,
      ...(parsed.data.birthDay !== undefined
        ? { birthDay: parsed.data.birthDay }
        : {}),
      ...(parsed.data.birthMonth !== undefined
        ? { birthMonth: parsed.data.birthMonth }
        : {}),
    });
    await audit({
      actorId: user.id,
      ip: await getRequestIp(),
      action: "customer.profile_update",
      entityType: "Customer",
      entityId: customer.id,
    });
    return {
      ok: true as const,
      customer: {
        id: updated.id,
        firstName: updated.firstName,
        lastName: updated.lastName,
        birthDay: updated.birthDay,
        birthMonth: updated.birthMonth,
      },
    };
  } catch (error) {
    const reason = error instanceof Error ? error.message : "ERROR";
    if (
      reason === "BAD_REQUEST" ||
      reason === "INVALID_BIRTHDAY" ||
      reason === "INVALID_BIRTHMONTH" ||
      reason === "NOT_FOUND"
    ) {
      return { ok: false as const, reason };
    }
    throw error;
  }
}

export async function updateMyConsentsAction(raw: unknown) {
  const schema = z
    .object({
      loyalty: z.boolean().optional(),
      marketing: z.boolean().optional(),
    })
    .strict();
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false as const, reason: "BAD_REQUEST" as const };
  }
  const user = await getSessionUser();
  if (!user || user.role !== "CUSTOMER") {
    return { ok: false as const, reason: "UNAUTHORIZED" as const };
  }
  const customer = await prisma.customer.findFirst({
    where: { userId: user.id, anonymizedAt: null },
  });
  if (!customer) {
    return { ok: false as const, reason: "UNAUTHORIZED" as const };
  }
  await updateConsents(prisma, customer.id, {
    ...(parsed.data.loyalty !== undefined
      ? { loyalty: parsed.data.loyalty }
      : {}),
    ...(parsed.data.marketing !== undefined
      ? { marketing: parsed.data.marketing }
      : {}),
  });
  await audit({
    actorId: user.id,
    ip: await getRequestIp(),
    action: "customer.consent_update",
    entityType: "Customer",
    entityId: customer.id,
  });
  return { ok: true as const };
}

export async function deleteMyAccountAction() {
  const user = await getSessionUser();
  if (!user || user.role !== "CUSTOMER") {
    return { ok: false as const, reason: "UNAUTHORIZED" as const };
  }
  const customer = await prisma.customer.findFirst({
    where: { userId: user.id, anonymizedAt: null },
  });
  if (!customer) {
    return { ok: false as const, reason: "UNAUTHORIZED" as const };
  }
  await anonymizeCustomer(prisma, customer.id);
  await destroySession();
  await audit({
    actorId: user.id,
    ip: await getRequestIp(),
    action: "customer.anonymize",
    entityType: "Customer",
    entityId: customer.id,
  });
  return { ok: true as const };
}

export async function logoutCustomerAction() {
  await destroySession();
  return { ok: true as const };
}
