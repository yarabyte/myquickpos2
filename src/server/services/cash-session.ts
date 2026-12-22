import type { PaymentMethod, PrismaClient } from "@prisma/client";
import { audit } from "@/lib/audit";
import { posEvents } from "@/server/services/pos-events";

async function aggregateSession(db: PrismaClient, sessionId: string) {
  const session = await db.cashSession.findUnique({
    where: { id: sessionId },
    include: {
      tickets: {
        include: {
          payments: true,
          order: {
            include: {
              discounts: true,
              lines: true,
            },
          },
        },
      },
    },
  });
  if (!session) {
    throw new Error("NOT_FOUND");
  }

  const byMethod = new Map<PaymentMethod, number>();
  let ticketCount = 0;
  let totalHt = 0;
  let totalVat = 0;
  let totalTtc = 0;
  let discountTotal = 0;
  let voidLineCount = 0;

  for (const ticket of session.tickets) {
    ticketCount += 1;
    totalHt += ticket.totalHt;
    totalVat += ticket.totalVat;
    totalTtc += ticket.totalTtc;
    for (const payment of ticket.payments) {
      byMethod.set(
        payment.method,
        (byMethod.get(payment.method) ?? 0) + payment.amount,
      );
    }
    for (const d of ticket.order.discounts) {
      discountTotal += d.amountApplied;
    }
    for (const line of ticket.order.lines) {
      if (line.status === "VOIDED") {
        voidLineCount += 1;
      }
    }
  }

  const expectedCash = session.openingFloat + (byMethod.get("CASH") ?? 0);

  return {
    session,
    ticketCount,
    totalHt,
    totalVat,
    totalTtc,
    discountTotal,
    voidLineCount,
    byMethod: Object.fromEntries(byMethod.entries()) as Partial<
      Record<PaymentMethod, number>
    >,
    expectedCash,
  };
}

export async function openSession(
  db: PrismaClient,
  input: { openedBy: string; openingFloat: number; id?: string },
) {
  const open = await db.cashSession.findFirst({
    where: { closedAt: null },
  });
  if (open) {
    throw new Error("SESSION_ALREADY_OPEN");
  }

  const session = await db.cashSession.create({
    data: {
      ...(input.id ? { id: input.id } : {}),
      openedBy: input.openedBy,
      openingFloat: input.openingFloat,
    },
  });

  posEvents.publish({
    type: "session.updated",
    payload: { cashSessionId: session.id, action: "opened" },
  });

  return session;
}

export async function closeSession(
  db: PrismaClient,
  input: {
    sessionId: string;
    closedBy: string;
    countedCash: number;
    deviceId?: string | null;
    ip?: string | null;
  },
) {
  return db
    .$transaction(async (tx) => {
      await tx.$executeRaw`
      SELECT id FROM "CashSession" WHERE id = ${input.sessionId} FOR UPDATE
    `;

      const session = await tx.cashSession.findUnique({
        where: { id: input.sessionId },
      });
      if (!session) {
        throw new Error("NOT_FOUND");
      }
      if (session.closedAt) {
        throw new Error("ALREADY_CLOSED");
      }

      const cashPayments = await tx.payment.aggregate({
        where: {
          method: "CASH",
          ticket: { cashSessionId: input.sessionId },
        },
        _sum: { amount: true },
      });
      const expectedCash =
        session.openingFloat + (cashPayments._sum.amount ?? 0);
      const variance = input.countedCash - expectedCash;

      await tx.cashSession.update({
        where: { id: input.sessionId },
        data: {
          closedBy: input.closedBy,
          closedAt: new Date(),
          countedCash: input.countedCash,
          expectedCash,
          variance,
        },
      });

      const reportZ = await buildReportZ(
        tx as unknown as PrismaClient,
        input.sessionId,
      );

      const closed = await tx.cashSession.update({
        where: { id: input.sessionId },
        data: { reportZJson: reportZ },
      });

      posEvents.publish({
        type: "session.updated",
        payload: { cashSessionId: session.id, action: "closed" },
      });

      return { closed, reportZ };
    })
    .then(async ({ closed, reportZ }) => {
      await audit({
        actorId: input.closedBy,
        deviceId: input.deviceId ?? null,
        ip: input.ip ?? null,
        action: "cash.session_closed",
        entityType: "CashSession",
        entityId: closed.id,
        after: {
          expectedCash: closed.expectedCash,
          countedCash: closed.countedCash,
          variance: closed.variance,
        },
      });
      return { ...closed, reportZ };
    });
}

export async function buildReportX(db: PrismaClient, sessionId: string) {
  const agg = await aggregateSession(db, sessionId);
  if (agg.session.closedAt) {
    throw new Error("SESSION_CLOSED");
  }
  return {
    sessionId,
    openedAt: agg.session.openedAt,
    openingFloat: agg.session.openingFloat,
    ticketCount: agg.ticketCount,
    totalHt: agg.totalHt,
    totalVat: agg.totalVat,
    totalTtc: agg.totalTtc,
    discountTotal: agg.discountTotal,
    voidLineCount: agg.voidLineCount,
    byMethod: agg.byMethod,
    expectedCash: agg.expectedCash,
  };
}

/** Live totals for the open cash session (or null if none). */
export async function getOpenSessionTotals(
  db: PrismaClient,
  sessionId: string,
): Promise<{ totalCollected: number; cashBalance: number }> {
  const agg = await aggregateSession(db, sessionId);
  return {
    totalCollected: agg.totalTtc,
    cashBalance: agg.expectedCash,
  };
}

export async function buildReportZ(db: PrismaClient, sessionId: string) {
  const agg = await aggregateSession(db, sessionId);
  return {
    sessionId,
    openedAt: agg.session.openedAt,
    closedAt: agg.session.closedAt,
    openingFloat: agg.session.openingFloat,
    ticketCount: agg.ticketCount,
    totalHt: agg.totalHt,
    totalVat: agg.totalVat,
    totalTtc: agg.totalTtc,
    discountTotal: agg.discountTotal,
    voidLineCount: agg.voidLineCount,
    byMethod: agg.byMethod,
    expectedCash: agg.expectedCash,
    countedCash: agg.session.countedCash,
    variance: agg.session.variance,
    openedBy: agg.session.openedBy,
    closedBy: agg.session.closedBy,
  };
}
