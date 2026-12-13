import type { Prisma, PrismaClient } from "@prisma/client";
import { getEnv } from "@/lib/env";
import {
  assertValidRule,
  creditsFromTicket,
  loyaltyProgress,
  rewardIssuePlan,
  type LoyaltyRuleSnapshot,
  type TicketLineForLoyalty,
} from "@/server/domain/loyalty";
import { generateVoucherDisplayCode } from "@/server/domain/voucher-code";
import {
  addDays,
  generateOpaqueToken,
  hashToken,
} from "@/server/domain/voucher-token";
type Tx = Prisma.TransactionClient;

function toSnapshot(rule: {
  version: number;
  x: number;
  y: number;
  eligibleProductIds: string[];
  rewardValidityDays: number;
  countMode: "PER_COVER" | "PER_VISIT";
  countVouchers: boolean;
}): LoyaltyRuleSnapshot {
  return {
    version: rule.version,
    x: rule.x,
    y: rule.y,
    eligibleProductIds: rule.eligibleProductIds,
    rewardValidityDays: rule.rewardValidityDays,
    countMode: rule.countMode,
    countVouchers: rule.countVouchers,
  };
}

export async function getActiveLoyaltyRule(
  db: PrismaClient | Tx,
): Promise<LoyaltyRuleSnapshot | null> {
  const rule = await db.loyaltyRule.findFirst({
    orderBy: { version: "desc" },
  });
  return rule ? toSnapshot(rule) : null;
}

export async function upsertLoyaltyRule(
  db: PrismaClient,
  input: {
    x: number;
    y: number;
    eligibleProductIds: string[];
    rewardValidityDays: number;
    countMode: "PER_COVER" | "PER_VISIT";
    countVouchers: boolean;
  },
) {
  const latest = await db.loyaltyRule.findFirst({
    orderBy: { version: "desc" },
  });
  const version = (latest?.version ?? 0) + 1;
  const snapshot: LoyaltyRuleSnapshot = {
    version,
    ...input,
  };
  assertValidRule(snapshot);
  return db.loyaltyRule.create({
    data: {
      version,
      x: input.x,
      y: input.y,
      eligibleProductIds: input.eligibleProductIds,
      rewardValidityDays: input.rewardValidityDays,
      countMode: input.countMode,
      countVouchers: input.countVouchers,
      activeFrom: new Date(),
    },
  });
}

export async function getCustomerLoyaltyBalance(
  db: PrismaClient | Tx,
  customerId: string,
): Promise<{
  balance: number;
  towardNext: number;
  rule: LoyaltyRuleSnapshot | null;
}> {
  const rule = await getActiveLoyaltyRule(db);
  const entries = await db.loyaltyLedger.findMany({
    where: { customerId },
    select: { delta: true, reason: true, ruleVersion: true, ticketId: true },
  });
  if (!rule) {
    const balance = entries.reduce((s, e) => s + e.delta, 0);
    return { balance, towardNext: 0, rule: null };
  }
  const progress = loyaltyProgress(entries, rule);
  return { balance: progress.balance, towardNext: progress.towardNext, rule };
}

async function hasLoyaltyConsent(
  db: PrismaClient | Tx,
  customerId: string,
): Promise<boolean> {
  const customer = await db.customer.findUnique({
    where: { id: customerId },
    select: { loyaltyConsentAt: true },
  });
  if (!customer) return false;
  const latest = await db.consent.findFirst({
    where: { customerId, type: "LOYALTY" },
    orderBy: { at: "desc" },
  });
  if (latest) return latest.granted;
  return Boolean(customer.loyaltyConsentAt);
}

/**
 * Credit loyalty for a paid ticket (idempotent on ticketId+PURCHASE).
 * Must run inside the same transaction as ticket creation when possible.
 */
export async function applyLoyaltyForPaidTicket(
  tx: Tx,
  input: {
    customerId: string;
    ticketId: string;
    lines: TicketLineForLoyalty[];
  },
): Promise<{
  credited: number;
  rewardsIssued: number;
  rewardExpiresAt: Date | null;
  notifyPhone: string | null;
}> {
  const empty = {
    credited: 0,
    rewardsIssued: 0,
    rewardExpiresAt: null as Date | null,
    notifyPhone: null as string | null,
  };
  const consented = await hasLoyaltyConsent(tx, input.customerId);
  if (!consented) {
    return empty;
  }

  const rule = await getActiveLoyaltyRule(tx);
  if (!rule) {
    return empty;
  }

  const existing = await tx.loyaltyLedger.findUnique({
    where: {
      ticketId_reason: { ticketId: input.ticketId, reason: "PURCHASE" },
    },
  });
  if (existing) {
    return { ...empty, credited: existing.delta };
  }

  const credits = creditsFromTicket(input.lines, rule);
  if (credits > 0) {
    await tx.loyaltyLedger.create({
      data: {
        customerId: input.customerId,
        delta: credits,
        reason: "PURCHASE",
        ticketId: input.ticketId,
        ruleVersion: rule.version,
      },
    });
  }

  const entries = await tx.loyaltyLedger.findMany({
    where: { customerId: input.customerId },
    select: { delta: true, reason: true, ruleVersion: true, ticketId: true },
  });
  const { balance } = loyaltyProgress(entries, rule);
  const plan = rewardIssuePlan(balance, rule);
  if (!plan) {
    return { ...empty, credited: credits };
  }

  await tx.loyaltyLedger.create({
    data: {
      customerId: input.customerId,
      delta: -plan.debit,
      reason: "REWARD_ISSUED",
      ticketId: input.ticketId,
      ruleVersion: rule.version,
    },
  });

  const pepper = getEnv().OTP_PEPPER;
  const expiresAt = addDays(new Date(), rule.rewardValidityDays);
  const productId = rule.eligibleProductIds[0];
  if (!productId) {
    return { ...empty, credited: credits };
  }

  for (let i = 0; i < plan.vouchersToIssue; i += 1) {
    const publicToken = generateOpaqueToken();
    const code = generateOpaqueToken();
    const displayCode = generateVoucherDisplayCode();
    await tx.voucher.create({
      data: {
        publicToken,
        displayCode,
        codeHash: hashToken(code, pepper),
        kind: "LOYALTY_REWARD",
        productId,
        status: "ACTIVE",
        ownerCustomerId: input.customerId,
        expiresAt,
        priceTtcSnapshot: 0,
      },
    });
  }

  const customer = await tx.customer.findUnique({
    where: { id: input.customerId },
    select: { phone: true },
  });

  return {
    credited: credits,
    rewardsIssued: plan.vouchersToIssue,
    rewardExpiresAt: expiresAt,
    notifyPhone: customer?.phone ?? null,
  };
}

export async function adjustLoyalty(
  db: PrismaClient,
  input: {
    customerId: string;
    delta: number;
    note: string;
    actorId: string;
  },
): Promise<void> {
  if (!Number.isInteger(input.delta) || input.delta === 0) {
    throw new Error("INVALID_DELTA");
  }
  if (!input.note.trim()) {
    throw new Error("REASON_REQUIRED");
  }
  await db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT id FROM "Customer" WHERE id = ${input.customerId} FOR UPDATE`;
      const customer = await tx.customer.findUnique({
        where: { id: input.customerId },
        select: { id: true },
      });
      if (!customer) {
        throw new Error("CUSTOMER_NOT_FOUND");
      }
      const rule = await getActiveLoyaltyRule(tx);
      await tx.loyaltyLedger.create({
        data: {
          customerId: input.customerId,
          delta: input.delta,
          reason: "ADJUSTMENT",
          ruleVersion: rule?.version ?? 0,
          note: input.note.trim(),
          actorId: input.actorId,
        },
      });
    },
    { isolationLevel: "Serializable" },
  );
}
