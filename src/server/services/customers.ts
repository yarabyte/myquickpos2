import type { CustomerSource, Prisma, PrismaClient } from "@prisma/client";
import { getEnv } from "@/lib/env";
import { maskPhoneDisplay, normalizePhone } from "@/lib/phone";
import { phoneFieldsForUser } from "@/lib/user-phone";
import {
  buildCustomerActivationLink,
  buildExpressWelcomeMessage,
} from "@/server/domain/customer-activation";
import { issueCustomerActivationToken } from "@/server/services/customer-activation-token";
import { formatCustomerNumber } from "@/server/domain/customer-number";
import { signCustomerQr } from "@/server/domain/customer-qr";
import { voucherState } from "@/server/domain/voucher-fsm";
import { WhatsAppPriority } from "@/server/domain/whatsapp-priority";
import { logger } from "@/lib/logger";
import { getCustomerLoyaltyBalance } from "@/server/services/loyalty";
import { listCustomerVouchers } from "@/server/services/vouchers";
import type { WhatsAppSender } from "@/server/services/whatsapp";

export const CONSENT_VERSION = "1.0";

export async function allocateCustomerNumber(
  db: PrismaClient,
  prefix?: string,
): Promise<string> {
  const settings = await db.settings.findUnique({ where: { id: "default" } });
  const p = prefix ?? settings?.customerNumberPrefix ?? "MQ";

  const seq = await db.$transaction(async (tx) => {
    await tx.customerNumberSequence.upsert({
      where: { id: "default" },
      create: { id: "default", value: 0 },
      update: {},
    });
    const updated = await tx.customerNumberSequence.update({
      where: { id: "default" },
      data: { value: { increment: 1 } },
    });
    return updated.value;
  });

  return formatCustomerNumber(seq, p);
}

export async function createCustomerWithUser(
  db: PrismaClient,
  input: {
    phone: string;
    firstName: string;
    lastName: string;
    birthDay?: number;
    birthMonth?: number;
    loyaltyConsent: boolean;
    marketingConsent: boolean;
    source?: CustomerSource;
    tags?: string[];
  },
) {
  const phone = normalizePhone(input.phone);
  if (!phone) {
    throw new Error("INVALID_PHONE");
  }
  if (
    input.birthDay !== undefined &&
    (input.birthDay < 1 || input.birthDay > 31)
  ) {
    throw new Error("INVALID_BIRTHDAY");
  }
  if (
    input.birthMonth !== undefined &&
    (input.birthMonth < 1 || input.birthMonth > 12)
  ) {
    throw new Error("INVALID_BIRTHMONTH");
  }

  const existingCustomer = await db.customer.findFirst({
    where: { phone, anonymizedAt: null },
  });
  if (existingCustomer) {
    throw new Error("PHONE_TAKEN");
  }

  // User.phone and Better Auth phoneNumber are both unique — staff or
  // a desynced phoneNumber must block customer creation with a clear reason.
  const existingUser = await db.user.findFirst({
    where: {
      deletedAt: null,
      OR: [{ phone }, { phoneNumber: phone }],
    },
    select: { id: true, role: true },
  });
  if (existingUser) {
    throw new Error(
      existingUser.role === "CUSTOMER" ? "PHONE_TAKEN" : "PHONE_STAFF",
    );
  }

  const customerNumber = await allocateCustomerNumber(db);
  const now = new Date();

  try {
    return await db.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          ...phoneFieldsForUser(phone),
          firstName: input.firstName,
          lastName: input.lastName,
          name: `${input.firstName} ${input.lastName}`.trim(),
          role: "CUSTOMER",
          isActive: true,
        },
      });

      const customer = await tx.customer.create({
        data: {
          userId: user.id,
          phone,
          firstName: input.firstName,
          lastName: input.lastName,
          birthDay: input.birthDay ?? null,
          birthMonth: input.birthMonth ?? null,
          customerNumber,
          source: input.source ?? "SELF_SIGNUP",
          tags: input.tags ?? [],
          loyaltyConsentAt: input.loyaltyConsent ? now : null,
          marketingConsentAt: input.marketingConsent ? now : null,
        },
      });

      const consents: Prisma.ConsentCreateManyInput[] = [
        {
          customerId: customer.id,
          type: "LOYALTY",
          granted: input.loyaltyConsent,
          version: CONSENT_VERSION,
          source: "SIGNUP",
          at: now,
        },
        {
          customerId: customer.id,
          type: "MARKETING",
          granted: input.marketingConsent,
          version: CONSENT_VERSION,
          source: "SIGNUP",
          at: now,
        },
      ];
      await tx.consent.createMany({ data: consents });

      return { user, customer };
    });
  } catch (error) {
    if (
      error instanceof Error &&
      "code" in error &&
      (error as { code?: string }).code === "P2002"
    ) {
      throw new Error("PHONE_TAKEN");
    }
    throw error;
  }
}

export async function createExpressCustomer(
  db: PrismaClient,
  sender: WhatsAppSender,
  input: { phone: string; firstName: string; lastName: string },
) {
  const created = await createCustomerWithUser(db, {
    ...input,
    loyaltyConsent: false,
    marketingConsent: false,
    source: "STAFF_EXPRESS",
  });

  const env = getEnv();
  const appUrl = env.APP_URL.replace(/\/$/, "");
  const settings = await db.settings.findUnique({
    where: { id: "default" },
    select: { name: true },
  });
  const restaurantName = settings?.name?.trim() || "MyQuickPOS";
  const activationToken = await issueCustomerActivationToken(
    db,
    created.customer.id,
  );
  const link = buildCustomerActivationLink(appUrl, activationToken);
  const body = buildExpressWelcomeMessage({
    firstName: created.customer.firstName ?? input.firstName,
    restaurantName,
    customerNumber: created.customer.customerNumber,
    link,
  });

  await sender.enqueue({
    phone: created.customer.phone,
    body,
    priority: WhatsAppPriority.TRANSACTIONAL,
    templateKey: "customer.activation",
    variables: {
      restaurant: restaurantName,
      link,
      prenom: created.customer.firstName ?? input.firstName,
      customerNumber: created.customer.customerNumber ?? "",
    },
  });

  return created;
}

export function buildCustomerQrToken(customerId: string): string {
  return signCustomerQr(customerId, getEnv().AUTH_SECRET);
}

export async function updateCustomer(
  db: PrismaClient,
  input: {
    customerId: string;
    firstName: string;
    lastName: string;
    phone: string;
    tags?: string[];
  },
) {
  const customer = await db.customer.findFirst({
    where: { id: input.customerId, anonymizedAt: null, deletedAt: null },
  });
  if (!customer) {
    throw new Error("NOT_FOUND");
  }

  const phone = normalizePhone(input.phone);
  if (!phone) {
    throw new Error("INVALID_PHONE");
  }

  if (phone !== customer.phone) {
    const existingCustomer = await db.customer.findFirst({
      where: {
        phone,
        anonymizedAt: null,
        id: { not: customer.id },
      },
      select: { id: true },
    });
    if (existingCustomer) {
      throw new Error("PHONE_TAKEN");
    }

    const existingUser = await db.user.findFirst({
      where: {
        deletedAt: null,
        ...(customer.userId ? { id: { not: customer.userId } } : {}),
        OR: [{ phone }, { phoneNumber: phone }],
      },
      select: { id: true, role: true },
    });
    if (existingUser) {
      throw new Error(
        existingUser.role === "CUSTOMER" ? "PHONE_TAKEN" : "PHONE_STAFF",
      );
    }
  }

  const firstName = input.firstName.trim();
  const lastName = input.lastName.trim();
  if (!firstName || !lastName) {
    throw new Error("BAD_REQUEST");
  }

  try {
    return await db.$transaction(async (tx) => {
      const updated = await tx.customer.update({
        where: { id: customer.id },
        data: {
          firstName,
          lastName,
          phone,
          ...(input.tags !== undefined ? { tags: input.tags } : {}),
        },
      });

      if (customer.userId) {
        await tx.user.update({
          where: { id: customer.userId },
          data: {
            ...phoneFieldsForUser(phone),
            firstName,
            lastName,
            name: `${firstName} ${lastName}`.trim(),
          },
        });
      }

      return updated;
    });
  } catch (error) {
    if (
      error instanceof Error &&
      "code" in error &&
      (error as { code?: string }).code === "P2002"
    ) {
      throw new Error("PHONE_TAKEN");
    }
    throw error;
  }
}

export async function anonymizeCustomer(
  db: PrismaClient,
  customerId: string,
): Promise<void> {
  const customer = await db.customer.findFirst({
    where: { id: customerId, anonymizedAt: null },
  });
  if (!customer) {
    throw new Error("NOT_FOUND");
  }

  const anonPhone = `anon-${customer.id.slice(0, 12)}`;
  await db.$transaction(async (tx) => {
    await tx.customer.update({
      where: { id: customer.id },
      data: {
        phone: anonPhone,
        firstName: null,
        lastName: null,
        birthDay: null,
        birthMonth: null,
        tags: [],
        marketingConsentAt: null,
        loyaltyConsentAt: null,
        anonymizedAt: new Date(),
        deletedAt: new Date(),
      },
    });
    if (customer.userId) {
      await tx.user.update({
        where: { id: customer.userId },
        data: {
          ...phoneFieldsForUser(anonPhone),
          firstName: "Anonyme",
          lastName: "Anonyme",
          name: "Anonyme",
          isActive: false,
          deletedAt: new Date(),
        },
      });
      await tx.session.deleteMany({ where: { userId: customer.userId } });
    }
    await tx.consent.create({
      data: {
        customerId: customer.id,
        type: "MARKETING",
        granted: false,
        version: CONSENT_VERSION,
        source: "PREFERENCES",
      },
    });
  });
}

export async function updateCustomerSelfProfile(
  db: PrismaClient,
  input: {
    customerId: string;
    firstName: string;
    lastName: string;
    birthDay?: number | null;
    birthMonth?: number | null;
  },
) {
  const customer = await db.customer.findFirst({
    where: { id: input.customerId, anonymizedAt: null, deletedAt: null },
  });
  if (!customer) {
    throw new Error("NOT_FOUND");
  }

  const firstName = input.firstName.trim();
  const lastName = input.lastName.trim();
  if (!firstName || !lastName) {
    throw new Error("BAD_REQUEST");
  }

  let birthDay = customer.birthDay;
  let birthMonth = customer.birthMonth;
  if (input.birthDay !== undefined) {
    if (input.birthDay === null) {
      birthDay = null;
    } else if (input.birthDay < 1 || input.birthDay > 31) {
      throw new Error("INVALID_BIRTHDAY");
    } else {
      birthDay = input.birthDay;
    }
  }
  if (input.birthMonth !== undefined) {
    if (input.birthMonth === null) {
      birthMonth = null;
    } else if (input.birthMonth < 1 || input.birthMonth > 12) {
      throw new Error("INVALID_BIRTHMONTH");
    } else {
      birthMonth = input.birthMonth;
    }
  }

  return db.$transaction(async (tx) => {
    const updated = await tx.customer.update({
      where: { id: customer.id },
      data: {
        firstName,
        lastName,
        birthDay,
        birthMonth,
      },
    });
    if (customer.userId) {
      await tx.user.update({
        where: { id: customer.userId },
        data: {
          firstName,
          lastName,
          name: `${firstName} ${lastName}`.trim(),
        },
      });
    }
    return updated;
  });
}

export async function updateConsents(
  db: PrismaClient,
  customerId: string,
  input: { loyalty?: boolean; marketing?: boolean },
): Promise<void> {
  const now = new Date();
  await db.$transaction(async (tx) => {
    if (input.loyalty !== undefined) {
      await tx.consent.create({
        data: {
          customerId,
          type: "LOYALTY",
          granted: input.loyalty,
          version: CONSENT_VERSION,
          source: "PREFERENCES",
          at: now,
        },
      });
      await tx.customer.update({
        where: { id: customerId },
        data: { loyaltyConsentAt: input.loyalty ? now : null },
      });
    }
    if (input.marketing !== undefined) {
      await tx.consent.create({
        data: {
          customerId,
          type: "MARKETING",
          granted: input.marketing,
          version: CONSENT_VERSION,
          source: "PREFERENCES",
          at: now,
        },
      });
      await tx.customer.update({
        where: { id: customerId },
        data: { marketingConsentAt: input.marketing ? now : null },
      });
      if (!input.marketing) {
        const customer = await tx.customer.findUniqueOrThrow({
          where: { id: customerId },
        });
        await tx.outboundMessage.updateMany({
          where: {
            to: customer.phone,
            requiresMarketingConsent: true,
            status: { in: ["QUEUED", "SENDING"] },
          },
          data: { status: "CANCELLED", error: "CONSENT_REVOKED" },
        });
      }
    }
  });
}

export type CustomerSearchHit = {
  id: string;
  customerNumber: string | null;
  firstName: string | null;
  lastName: string | null;
  phoneMasked: string;
};

export async function searchCustomers(
  db: PrismaClient,
  query: string,
  limit = 10,
): Promise<CustomerSearchHit[]> {
  const q = query.trim();
  if (q.length < 2) {
    return [];
  }

  const take = Math.min(Math.max(limit, 1), 20);
  const byNumber = await db.customer.findMany({
    where: {
      anonymizedAt: null,
      deletedAt: null,
      customerNumber: { equals: q.toUpperCase(), mode: "insensitive" },
    },
    take,
  });

  const byName =
    byNumber.length >= take
      ? []
      : await db.customer.findMany({
          where: {
            anonymizedAt: null,
            deletedAt: null,
            OR: [
              { firstName: { contains: q, mode: "insensitive" } },
              { lastName: { contains: q, mode: "insensitive" } },
            ],
          },
          take: take - byNumber.length,
          orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
        });

  const merged = [...byNumber, ...byName];
  return merged.map((c) => ({
    id: c.id,
    customerNumber: c.customerNumber,
    firstName: c.firstName,
    lastName: c.lastName,
    phoneMasked: maskPhoneDisplay(c.phone),
  }));
}

export async function listCustomers(
  db: PrismaClient,
  input: {
    search?: string;
    tag?: string;
    take?: number;
    skip?: number;
  },
) {
  const take = Math.min(input.take ?? 20, 100);
  const skip = input.skip ?? 0;
  const where: Prisma.CustomerWhereInput = {
    anonymizedAt: null,
    deletedAt: null,
  };
  if (input.tag) {
    where.tags = { has: input.tag };
  }
  if (input.search && input.search.trim().length >= 2) {
    const q = input.search.trim();
    where.OR = [
      { customerNumber: { contains: q, mode: "insensitive" } },
      { firstName: { contains: q, mode: "insensitive" } },
      { lastName: { contains: q, mode: "insensitive" } },
      { phone: { contains: q } },
    ];
  }

  const [items, total] = await Promise.all([
    db.customer.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take,
      skip,
    }),
    db.customer.count({ where }),
  ]);

  const summaries = await customerListSummaries(
    db,
    items.map((c) => c.id),
  );

  return {
    total,
    items: items.map((c) => {
      const summary = summaries.get(c.id);
      return {
        id: c.id,
        customerNumber: c.customerNumber,
        firstName: c.firstName,
        lastName: c.lastName,
        phoneMasked: maskPhoneDisplay(c.phone),
        tags: c.tags,
        createdAt: c.createdAt,
        lastVisitAt: summary?.lastVisitAt ?? null,
        loyaltyBalance: summary?.loyaltyBalance ?? 0,
        activeVoucherCount: summary?.activeVoucherCount ?? 0,
      };
    }),
  };
}

const ACTIVE_VOUCHER_STATUSES = ["ACTIVE", "TRANSFER_PENDING"] as const;

async function customerListSummaries(
  db: PrismaClient,
  customerIds: string[],
): Promise<
  Map<
    string,
    {
      lastVisitAt: Date | null;
      loyaltyBalance: number;
      activeVoucherCount: number;
    }
  >
> {
  const map = new Map<
    string,
    {
      lastVisitAt: Date | null;
      loyaltyBalance: number;
      activeVoucherCount: number;
    }
  >();
  for (const id of customerIds) {
    map.set(id, {
      lastVisitAt: null,
      loyaltyBalance: 0,
      activeVoucherCount: 0,
    });
  }
  if (customerIds.length === 0) return map;

  const now = new Date();
  const [paidVisits, ledger, vouchers] = await Promise.all([
    db.order.findMany({
      where: {
        customerId: { in: customerIds },
        status: "PAID",
        ticket: { isNot: null },
      },
      select: {
        customerId: true,
        ticket: { select: { createdAt: true } },
      },
    }),
    db.loyaltyLedger.groupBy({
      by: ["customerId"],
      where: { customerId: { in: customerIds } },
      _sum: { delta: true },
    }),
    db.voucher.findMany({
      where: {
        ownerCustomerId: { in: customerIds },
        status: { in: [...ACTIVE_VOUCHER_STATUSES] },
      },
      select: {
        ownerCustomerId: true,
        status: true,
        expiresAt: true,
        transferredOnce: true,
      },
    }),
  ]);

  for (const visit of paidVisits) {
    if (!visit.customerId || !visit.ticket) continue;
    const row = map.get(visit.customerId);
    if (!row) continue;
    const at = visit.ticket.createdAt;
    if (!row.lastVisitAt || at.getTime() > row.lastVisitAt.getTime()) {
      row.lastVisitAt = at;
    }
  }

  for (const entry of ledger) {
    const row = map.get(entry.customerId);
    if (!row) continue;
    row.loyaltyBalance = entry._sum.delta ?? 0;
  }

  for (const voucher of vouchers) {
    if (!voucher.ownerCustomerId) continue;
    const state = voucherState(
      {
        status: voucher.status,
        expiresAt: voucher.expiresAt,
        transferredOnce: voucher.transferredOnce,
      },
      now,
    );
    if (state !== "ACTIVE" && state !== "TRANSFER_PENDING") continue;
    const row = map.get(voucher.ownerCustomerId);
    if (!row) continue;
    row.activeVoucherCount += 1;
  }

  return map;
}

function latestConsentGranted(
  consents: Array<{ type: string; granted: boolean }>,
  type: "LOYALTY" | "MARKETING",
  fallbackAt: Date | null,
): boolean {
  const latest = consents.find((c) => c.type === type);
  if (latest) return latest.granted;
  return Boolean(fallbackAt);
}

async function loadDetailPart<T>(
  customerId: string,
  part: string,
  fallback: T,
  load: () => Promise<T>,
): Promise<T> {
  try {
    return await load();
  } catch (error) {
    logger.error(
      { err: error, customerId, part },
      "customer admin detail partial load failed",
    );
    return fallback;
  }
}

export async function getCustomerAdminDetail(
  db: PrismaClient,
  customerId: string,
) {
  const customer = await db.customer.findFirst({
    where: { id: customerId, anonymizedAt: null, deletedAt: null },
  });
  if (!customer) {
    throw new Error("NOT_FOUND");
  }

  const [consents, loyalty, vouchers, visits, visitCount] = await Promise.all([
    loadDetailPart(customer.id, "consents", [], () =>
      db.consent.findMany({
        where: { customerId: customer.id },
        orderBy: { at: "desc" },
        take: 20,
      }),
    ),
    loadDetailPart(
      customer.id,
      "loyalty",
      { balance: 0, towardNext: 0, rule: null },
      () => getCustomerLoyaltyBalance(db, customer.id),
    ),
    loadDetailPart(customer.id, "vouchers", [], () =>
      listCustomerVouchers(db, customer.id),
    ),
    loadDetailPart(customer.id, "visits", [], () =>
      db.order.findMany({
        where: {
          customerId: customer.id,
          status: "PAID",
          ticket: { isNot: null },
        },
        select: {
          id: true,
          outlet: true,
          covers: true,
          createdAt: true,
          ticket: {
            select: {
              fiscalNumber: true,
              totalTtc: true,
              createdAt: true,
            },
          },
        },
        orderBy: { updatedAt: "desc" },
        take: 12,
      }),
    ),
    loadDetailPart(customer.id, "visitCount", 0, () =>
      db.order.count({
        where: {
          customerId: customer.id,
          status: "PAID",
          ticket: { isNot: null },
        },
      }),
    ),
  ]);

  const datedVisits = visits
    .flatMap((v) => {
      if (!v.ticket) return [];
      return [
        {
          orderId: v.id,
          outlet: v.outlet,
          covers: v.covers,
          fiscalNumber: v.ticket.fiscalNumber,
          totalTtc: v.ticket.totalTtc,
          visitedAt: v.ticket.createdAt,
        },
      ];
    })
    .sort((a, b) => b.visitedAt.getTime() - a.visitedAt.getTime());

  return {
    id: customer.id,
    customerNumber: customer.customerNumber,
    firstName: customer.firstName,
    lastName: customer.lastName,
    phone: customer.phone,
    phoneMasked: maskPhoneDisplay(customer.phone),
    tags: customer.tags,
    birthDay: customer.birthDay,
    birthMonth: customer.birthMonth,
    source: customer.source,
    createdAt: customer.createdAt,
    loyaltyConsent: latestConsentGranted(
      consents,
      "LOYALTY",
      customer.loyaltyConsentAt,
    ),
    marketingConsent: latestConsentGranted(
      consents,
      "MARKETING",
      customer.marketingConsentAt,
    ),
    consents: consents.map((c) => ({
      type: c.type,
      granted: c.granted,
      at: c.at,
      version: c.version,
    })),
    loyalty: {
      balance: loyalty.balance,
      towardNext: loyalty.towardNext,
      needed: loyalty.rule?.x ?? 0,
      rewardCount: loyalty.rule?.y ?? 0,
      ruleVersion: loyalty.rule?.version ?? null,
    },
    vouchers: vouchers.map((v) => ({
      id: v.id,
      kind: v.kind,
      status: v.status,
      effectiveStatus: v.effectiveStatus,
      displayCode: v.displayCode,
      productName: v.productName,
      expiresAt: v.expiresAt,
      transferredOnce: v.transferredOnce,
    })),
    activeVoucherCount: vouchers.filter(
      (v) =>
        v.effectiveStatus === "ACTIVE" ||
        v.effectiveStatus === "TRANSFER_PENDING",
    ).length,
    lastVisitAt: datedVisits[0]?.visitedAt ?? null,
    visitCount,
    visits: datedVisits,
  };
}
