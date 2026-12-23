"use server";

import { z } from "zod";
import { getEnv } from "@/lib/env";
import { prisma } from "@/lib/db";
import { getRequestIp, getSessionUser } from "@/lib/session";
import { audit } from "@/lib/audit";
import { rateLimit } from "@/lib/rate-limit";
import {
  acceptIncomingGift,
  acceptVoucherGift,
  cancelVoucherGift,
  listClientSpaceVouchers,
  listIncomingPendingGifts,
  offerVoucherGift,
  reservePrepaidFromClient,
} from "@/server/services/vouchers";
import { getCustomerLoyaltyBalance } from "@/server/services/loyalty";
import { QueuedWhatsAppSender } from "@/server/services/whatsapp";

const sender = new QueuedWhatsAppSender(prisma);

async function requireCustomer() {
  const user = await getSessionUser();
  if (!user || user.role !== "CUSTOMER") {
    return null;
  }
  const customer = await prisma.customer.findFirst({
    where: { userId: user.id, anonymizedAt: null },
  });
  if (!customer) return null;
  return { user, customer };
}

export async function getMyLoyaltyAction() {
  const ctx = await requireCustomer();
  if (!ctx) return { ok: false as const, reason: "UNAUTHORIZED" as const };
  const balance = await getCustomerLoyaltyBalance(prisma, ctx.customer.id);
  const vouchers = await listClientSpaceVouchers(prisma, ctx.customer.id);
  const incomingGifts = await listIncomingPendingGifts(
    prisma,
    ctx.customer.phone,
  );
  return { ok: true as const, ...balance, vouchers, incomingGifts };
}

export async function reserveVouchersAction(raw: unknown) {
  const parsed = z
    .object({
      productId: z.string().min(1),
      quantity: z.number().int().min(1).max(10),
    })
    .strict()
    .safeParse(raw);
  if (!parsed.success) {
    return { ok: false as const, reason: "BAD_REQUEST" as const };
  }
  const ctx = await requireCustomer();
  if (!ctx) return { ok: false as const, reason: "UNAUTHORIZED" as const };
  const created = await reservePrepaidFromClient(prisma, {
    customerId: ctx.customer.id,
    productId: parsed.data.productId,
    quantity: parsed.data.quantity,
  });
  return { ok: true as const, vouchers: created };
}

export async function offerGiftAction(raw: unknown) {
  const parsed = z
    .object({
      voucherId: z.string().min(1),
      toPhone: z.string().min(8).max(20),
      toName: z.string().min(1).max(80),
      message: z.string().max(200).optional(),
    })
    .strict()
    .safeParse(raw);
  if (!parsed.success) {
    return { ok: false as const, reason: "BAD_REQUEST" as const };
  }
  const ctx = await requireCustomer();
  if (!ctx) return { ok: false as const, reason: "UNAUTHORIZED" as const };
  try {
    const result = await offerVoucherGift(prisma, sender, {
      voucherId: parsed.data.voucherId,
      fromCustomerId: ctx.customer.id,
      toPhone: parsed.data.toPhone,
      toName: parsed.data.toName.trim(),
      ...(parsed.data.message ? { message: parsed.data.message } : {}),
    });
    await audit({
      actorId: ctx.user.id,
      ip: await getRequestIp(),
      action: "voucher.gift_offer",
      entityType: "Voucher",
      entityId: parsed.data.voucherId,
    });
    return { ok: true as const, ...result };
  } catch (error) {
    const msg = error instanceof Error ? error.message : "ERROR";
    return { ok: false as const, reason: msg };
  }
}

export async function cancelGiftAction(raw: unknown) {
  const parsed = z
    .object({ transferId: z.string().min(1) })
    .strict()
    .safeParse(raw);
  if (!parsed.success) {
    return { ok: false as const, reason: "BAD_REQUEST" as const };
  }
  const ctx = await requireCustomer();
  if (!ctx) return { ok: false as const, reason: "UNAUTHORIZED" as const };
  try {
    await cancelVoucherGift(prisma, {
      transferId: parsed.data.transferId,
      fromCustomerId: ctx.customer.id,
    });
    return { ok: true as const };
  } catch {
    return { ok: false as const, reason: "ERROR" as const };
  }
}

export async function acceptIncomingGiftAction(raw: unknown) {
  const parsed = z
    .object({ transferId: z.string().min(1).max(64) })
    .strict()
    .safeParse(raw);
  if (!parsed.success) {
    return { ok: false as const, reason: "BAD_REQUEST" as const };
  }

  const ip = (await getRequestIp()) ?? "0.0.0.0";
  try {
    await rateLimit(`gift:${ip}`, 20, 60 * 60);
  } catch {
    return { ok: false as const, reason: "RATE_LIMIT" as const };
  }

  const ctx = await requireCustomer();
  if (!ctx) return { ok: false as const, reason: "UNAUTHORIZED" as const };

  try {
    const result = await acceptIncomingGift(prisma, {
      transferId: parsed.data.transferId,
      acceptorCustomerId: ctx.customer.id,
      acceptorPhone: ctx.customer.phone,
    });
    await audit({
      actorId: ctx.user.id,
      ip,
      action: "voucher.gift_accept",
      entityType: "Voucher",
      entityId: result.voucherId,
    });
    return {
      ok: true as const,
      voucherId: result.voucherId,
      publicToken: result.publicToken,
      displayCode: result.displayCode,
    };
  } catch (error) {
    const msg = error instanceof Error ? error.message : "ERROR";
    if (msg === "PHONE_MISMATCH" || msg === "NOT_FOUND") {
      return { ok: false as const, reason: "INVALID" as const };
    }
    return { ok: false as const, reason: msg };
  }
}

export async function acceptGiftAction(raw: unknown) {
  const parsed = z
    .object({ token: z.string().min(10).max(200) })
    .strict()
    .safeParse(raw);
  if (!parsed.success) {
    return { ok: false as const, reason: "BAD_REQUEST" as const };
  }

  const ip = (await getRequestIp()) ?? "0.0.0.0";
  try {
    await rateLimit(`gift:${ip}`, 20, 60 * 60);
  } catch {
    return { ok: false as const, reason: "RATE_LIMIT" as const };
  }

  const ctx = await requireCustomer();
  if (!ctx) return { ok: false as const, reason: "UNAUTHORIZED" as const };

  try {
    const result = await acceptVoucherGift(prisma, {
      rawToken: parsed.data.token,
      acceptorCustomerId: ctx.customer.id,
      acceptorPhone: ctx.customer.phone,
    });
    await audit({
      actorId: ctx.user.id,
      ip,
      action: "voucher.gift_accept",
      entityType: "Voucher",
      entityId: result.voucherId,
    });
    return {
      ok: true as const,
      voucherId: result.voucherId,
      publicToken: result.publicToken,
      displayCode: result.displayCode,
    };
  } catch (error) {
    const msg = error instanceof Error ? error.message : "ERROR";
    // Generic to avoid leaking gift status to wrong party
    if (msg === "PHONE_MISMATCH" || msg === "NOT_FOUND") {
      return { ok: false as const, reason: "INVALID" as const };
    }
    return { ok: false as const, reason: msg };
  }
}

/** Peek gift link without revealing owner details to unauthenticated users. */
export async function peekGiftAction(raw: unknown) {
  const parsed = z
    .object({ token: z.string().min(10).max(200) })
    .strict()
    .safeParse(raw);
  if (!parsed.success) {
    return { ok: false as const, reason: "BAD_REQUEST" as const };
  }
  // Always same shape whether valid or not when unauthenticated.
  const user = await getSessionUser();
  if (!user) {
    return {
      ok: true as const,
      requiresAuth: true as const,
      appUrl: getEnv().APP_URL,
    };
  }
  return {
    ok: true as const,
    requiresAuth: false as const,
    appUrl: getEnv().APP_URL,
  };
}
