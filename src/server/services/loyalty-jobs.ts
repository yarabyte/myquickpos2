import type { PrismaClient } from "@prisma/client";
import { getEnv } from "@/lib/env";
import { logger } from "@/lib/logger";
import { voucherState } from "@/server/domain/voucher-fsm";
import { renderTemplate } from "@/server/domain/template-render";
import { WhatsAppPriority } from "@/server/domain/whatsapp-priority";
import { QueuedWhatsAppSender } from "@/server/services/whatsapp";
import { dayKeyInTimezone } from "@/server/domain/token-bucket";

/** Expire vouchers whose clock has passed. */
export async function expireVouchersJob(db: PrismaClient): Promise<number> {
  const now = new Date();
  const candidates = await db.voucher.findMany({
    where: {
      status: { in: ["ACTIVE", "PENDING_PAYMENT", "TRANSFER_PENDING"] },
      expiresAt: { lte: now },
    },
    take: 500,
  });
  let n = 0;
  for (const v of candidates) {
    const state = voucherState(
      {
        status: v.status,
        expiresAt: v.expiresAt,
        transferredOnce: v.transferredOnce,
      },
      now,
    );
    if (state === "EXPIRED") {
      await db.voucher.update({
        where: { id: v.id },
        data: { status: "EXPIRED" },
      });
      n += 1;
    }
  }
  return n;
}

/** Reminder J-7 before expiry (loyalty/transactional). */
export async function remindVoucherExpiryJob(
  db: PrismaClient,
): Promise<number> {
  const now = new Date();
  const in7 = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  const dayStart = new Date(in7);
  dayStart.setUTCHours(0, 0, 0, 0);
  const dayEnd = new Date(in7);
  dayEnd.setUTCHours(23, 59, 59, 999);

  const vouchers = await db.voucher.findMany({
    where: {
      status: "ACTIVE",
      ownerCustomerId: { not: null },
      expiresAt: { gte: dayStart, lte: dayEnd },
    },
    include: { owner: true },
    take: 200,
  });

  const sender = new QueuedWhatsAppSender(db);
  const tmpl = await db.messageTemplate.findUnique({
    where: { key: "voucher.expiry_reminder" },
  });
  let n = 0;
  for (const v of vouchers) {
    if (!v.owner) continue;
    const expires = v.expiresAt?.toISOString().slice(0, 10) ?? "";
    const body = tmpl
      ? renderTemplate(tmpl.body, { expires })
      : `Votre bon expire le ${expires}.`;
    await sender.enqueue({
      phone: v.owner.phone,
      body,
      priority: WhatsAppPriority.TRANSACTIONAL,
      templateKey: "voucher.expiry_reminder",
    });
    n += 1;
  }
  return n;
}

/**
 * Birthday messages once per year, at configured Douala hour, marketing consent required.
 */
export async function sendBirthdayMessagesJob(
  db: PrismaClient,
  now: Date = new Date(),
): Promise<number> {
  const settings = await db.settings.findUnique({ where: { id: "default" } });
  const hour = settings?.birthdayHour ?? 9;
  const doualaHour = Number.parseInt(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Africa/Douala",
      hour: "2-digit",
      hour12: false,
    }).format(now),
    10,
  );
  if (doualaHour !== hour) {
    return 0;
  }

  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Douala",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).formatToParts(now);
  const day = Number(parts.find((p) => p.type === "day")?.value);
  const month = Number(parts.find((p) => p.type === "month")?.value);
  const year = Number(parts.find((p) => p.type === "year")?.value);
  if (!day || !month || !year) return 0;

  const customers = await db.customer.findMany({
    where: {
      birthDay: day,
      birthMonth: month,
      anonymizedAt: null,
      deletedAt: null,
      marketingConsentAt: { not: null },
    },
    take: 200,
  });

  const sender = new QueuedWhatsAppSender(db);
  const tmpl = await db.messageTemplate.findUnique({
    where: { key: "birthday" },
  });
  const restaurant = settings?.name ?? "MyQuickPOS";
  let n = 0;

  for (const c of customers) {
    const latestMarketing = await db.consent.findFirst({
      where: { customerId: c.id, type: "MARKETING" },
      orderBy: { at: "desc" },
    });
    if (latestMarketing && !latestMarketing.granted) continue;

    try {
      await db.birthdaySend.create({
        data: { customerId: c.id, year },
      });
    } catch {
      // unique violation — already sent this year
      continue;
    }

    const name = c.firstName ?? "client";
    const body = tmpl
      ? renderTemplate(tmpl.body, { name, restaurant })
      : `Joyeux anniversaire ${name} !`;
    await sender.enqueue({
      phone: c.phone,
      body,
      priority: WhatsAppPriority.LOYALTY,
      templateKey: "birthday",
      requiresMarketingConsent: true,
    });
    n += 1;
  }

  logger.info(
    { n, day, month, year, dayKey: dayKeyInTimezone(now) },
    "birthday job done",
  );
  void getEnv();
  return n;
}
