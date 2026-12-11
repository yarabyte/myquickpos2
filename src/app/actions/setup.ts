"use server";

import { z } from "zod";
import { prisma } from "@/lib/db";
import { getRequestIp } from "@/lib/session";
import {
  OtpRateLimitError,
  requestOtp,
  verifyOtp,
} from "@/server/services/otp";
import {
  SetupAlreadyCompletedError,
  completeSetup,
} from "@/server/services/setup";
import { StubWhatsAppSender } from "@/server/services/whatsapp";

const sender = new StubWhatsAppSender(prisma);

export async function isSetupRequired(): Promise<boolean> {
  const settings = await prisma.settings.findUnique({
    where: { id: "default" },
  });
  return !settings?.installCompletedAt;
}

export async function requestSetupOtpAction(raw: unknown) {
  if (!(await isSetupRequired())) {
    return { ok: false as const, reason: "DONE" as const };
  }
  const parsed = z.object({ phone: z.string() }).strict().safeParse(raw);
  if (!parsed.success) {
    return { ok: true as const, retryAfterSeconds: 60 };
  }
  try {
    return await requestOtp(prisma, sender, {
      phone: parsed.data.phone,
      purpose: "SETUP_ADMIN",
      ip: (await getRequestIp()) ?? "0.0.0.0",
      allowUnknown: true,
    });
  } catch (error) {
    if (error instanceof OtpRateLimitError) {
      return { ok: false as const, status: 429 as const };
    }
    throw error;
  }
}

export async function completeSetupAction(raw: unknown) {
  if (!(await isSetupRequired())) {
    return { ok: false as const, reason: "DONE" as const };
  }

  const schema = z
    .object({
      phone: z.string(),
      code: z.string().regex(/^\d{6}$/),
      adminFirstName: z.string().min(1).max(80),
      adminLastName: z.string().min(1).max(80),
      adminPin: z.string().regex(/^\d{4}$/),
      name: z.string().min(1).max(120),
      primary: z.string().regex(/^#[0-9a-fA-F]{6}$/),
      secondary: z.string().regex(/^#[0-9a-fA-F]{6}$/),
      accent: z.string().regex(/^#[0-9a-fA-F]{6}$/),
      legalName: z.string().max(200).optional(),
      niu: z.string().max(50).optional(),
      rccm: z.string().max(50).optional(),
      address: z.string().max(300).optional(),
      businessPhone: z.string().max(30).optional(),
      taxRegime: z.string().max(50).optional(),
      vatRateBps: z.number().int().min(0).max(10_000).optional(),
    })
    .strict();

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false as const, reason: "INVALID" as const };
  }

  const otp = await verifyOtp(prisma, {
    phone: parsed.data.phone,
    code: parsed.data.code,
    purpose: "SETUP_ADMIN",
  });
  if (!otp.ok) {
    return { ok: false as const, reason: otp.reason };
  }

  try {
    const result = await completeSetup(prisma, {
      adminPhone: parsed.data.phone,
      adminFirstName: parsed.data.adminFirstName,
      adminLastName: parsed.data.adminLastName,
      adminPin: parsed.data.adminPin,
      name: parsed.data.name,
      primary: parsed.data.primary,
      secondary: parsed.data.secondary,
      accent: parsed.data.accent,
      ...(parsed.data.legalName !== undefined
        ? { legalName: parsed.data.legalName }
        : {}),
      ...(parsed.data.niu !== undefined ? { niu: parsed.data.niu } : {}),
      ...(parsed.data.rccm !== undefined ? { rccm: parsed.data.rccm } : {}),
      ...(parsed.data.address !== undefined
        ? { address: parsed.data.address }
        : {}),
      ...(parsed.data.businessPhone !== undefined
        ? { phone: parsed.data.businessPhone }
        : {}),
      ...(parsed.data.taxRegime !== undefined
        ? { taxRegime: parsed.data.taxRegime }
        : {}),
      ...(parsed.data.vatRateBps !== undefined
        ? { vatRateBps: parsed.data.vatRateBps }
        : {}),
      ip: await getRequestIp(),
    });
    return {
      ok: true as const,
      recoveryCodes: result.recoveryCodes,
      adminId: result.adminId,
    };
  } catch (error) {
    if (error instanceof SetupAlreadyCompletedError) {
      return { ok: false as const, reason: "DONE" as const };
    }
    throw error;
  }
}
