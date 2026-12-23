import type { PaymentMethod, PrismaClient } from "@prisma/client";
import { audit } from "@/lib/audit";
import { assertMoney, sumMoney } from "@/lib/money";
import { canTransition } from "@/server/domain/order-fsm";
import { paymentsIncludeCash } from "@/server/domain/print-payload";
import { applyLoyaltyForPaidTicket } from "@/server/services/loyalty";
import { mapOrderToTotals } from "@/server/services/orders";
import { posEvents } from "@/server/services/pos-events";
import { invalidateStatsCache } from "@/server/services/stats-cache";
import type { PrintInstruction } from "@/server/domain/print-payload";
import { createReceiptPrintJob } from "@/server/services/print-jobs";
import {
  uniqueVoucherTokensFromLines,
  voucherPublicTokenFromOptions,
} from "@/server/domain/voucher-order-tokens";
import { redeemVoucherInTx } from "@/server/services/vouchers";
import { renderTemplate } from "@/server/domain/template-render";
import { WhatsAppPriority } from "@/server/domain/whatsapp-priority";
import { wouldExceedCreditLimit } from "@/server/services/companies";
import { QueuedWhatsAppSender } from "@/server/services/whatsapp";

const METHODS_NEEDING_REFERENCE = new Set<PaymentMethod>([
  "ORANGE_MONEY",
  "MTN_MOMO",
  "CARD",
]);

const METHODS_UNAVAILABLE = new Set<PaymentMethod>(["LOYALTY"]);

export type PaymentInput = {
  method: PaymentMethod;
  amount: number;
  reference?: string;
  idempotencyKey: string;
  voucherPublicToken?: string;
};

export type CollectPaymentResult = {
  ticketId: string;
  fiscalNumber: number;
  orderId: string;
  totalTtc: number;
  payments: Array<{
    id: string;
    method: PaymentMethod;
    amount: number;
    idempotencyKey: string;
  }>;
  loyalty?: { credited: number; rewardsIssued: number };
  print?: PrintInstruction;
};

function validatePayments(payments: PaymentInput[]) {
  for (const p of payments) {
    assertMoney(p.amount);
    if (METHODS_UNAVAILABLE.has(p.method)) {
      throw new Error("METHOD_NOT_AVAILABLE");
    }
    if (p.method === "COMPANY_ACCOUNT") {
      /* validated in collectPayment when order is loaded */
    }
    if (p.method === "VOUCHER" && !p.voucherPublicToken?.trim()) {
      throw new Error("VOUCHER_TOKEN_REQUIRED");
    }
    if (METHODS_NEEDING_REFERENCE.has(p.method) && !p.reference?.trim()) {
      throw new Error("REFERENCE_REQUIRED");
    }
  }
}

async function freeTableIfIdle(
  tx: Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0],
  tableId: string,
) {
  const openCount = await tx.order.count({
    where: {
      tableId,
      status: { in: ["OPEN", "SENT"] },
    },
  });
  if (openCount === 0) {
    await tx.table.update({
      where: { id: tableId },
      data: { status: "FREE" },
    });
    posEvents.publish({
      type: "table.updated",
      payload: { tableId, status: "FREE" },
    });
  }
}

function linePaidByVoucher(options: unknown): boolean {
  return voucherPublicTokenFromOptions(options) !== null;
}

export async function collectPayment(
  db: PrismaClient,
  input: {
    orderId: string;
    payments: PaymentInput[];
    cashSessionId: string;
    actorId: string;
    deviceId?: string | null;
    ip?: string | null;
    provisionalNumber?: string;
  },
): Promise<CollectPaymentResult> {
  validatePayments(input.payments);

  const keys = input.payments.map((p) => p.idempotencyKey);
  const existing =
    keys.length > 0
      ? await db.payment.findFirst({
          where: { idempotencyKey: { in: keys } },
          include: {
            ticket: true,
            order: true,
          },
        })
      : null;
  if (existing) {
    const siblings = await db.payment.findMany({
      where: { ticketId: existing.ticketId },
    });
    return {
      ticketId: existing.ticketId,
      fiscalNumber: existing.ticket.fiscalNumber,
      orderId: existing.orderId,
      totalTtc: existing.ticket.totalTtc,
      payments: siblings.map((s) => ({
        id: s.id,
        method: s.method,
        amount: s.amount,
        idempotencyKey: s.idempotencyKey,
      })),
    };
  }

  const maxAttempts = 5;
  let lastError: unknown;
  type LoyaltyNotify = {
    phone: string;
    count: number;
    expires: string;
  };
  const loyaltyNotifyBox: { current: LoyaltyNotify | null } = { current: null };

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      const result = await db.$transaction(
        async (tx) => {
          await tx.$executeRaw`SELECT id FROM "Order" WHERE id = ${input.orderId} FOR UPDATE`;
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(872364101)`;

          const session = await tx.cashSession.findUnique({
            where: { id: input.cashSessionId },
          });
          if (!session || session.closedAt) {
            throw new Error("SESSION_CLOSED");
          }

          const order = await tx.order.findUnique({
            where: { id: input.orderId },
            include: { lines: true, discounts: true, ticket: true },
          });
          if (!order) {
            throw new Error("NOT_FOUND");
          }
          if (order.ticket) {
            throw new Error("ALREADY_PAID");
          }
          if (!canTransition(order.status, "pay")) {
            throw new Error("INVALID_TRANSITION");
          }

          const totals = mapOrderToTotals(order);
          const paymentTotal = sumMoney(input.payments.map((p) => p.amount));
          if (input.payments.length === 0 && totals.totalTtc !== 0) {
            throw new Error("NO_PAYMENTS");
          }
          if (paymentTotal !== totals.totalTtc) {
            throw new Error("PAYMENT_MISMATCH");
          }

          const companyAccountAmount = sumMoney(
            input.payments
              .filter((p) => p.method === "COMPANY_ACCOUNT")
              .map((p) => p.amount),
          );
          if (companyAccountAmount > 0) {
            if (!order.companyId) {
              throw new Error("COMPANY_REQUIRED");
            }
            if (
              await wouldExceedCreditLimit(
                tx as unknown as PrismaClient,
                order.companyId,
                companyAccountAmount,
              )
            ) {
              throw new Error("CREDIT_LIMIT_EXCEEDED");
            }
          }

          const fiscalRows = await tx.$queryRaw<[{ n: bigint | number }]>`
            SELECT COALESCE(MAX("fiscalNumber"), 0) + 1 AS n FROM "Ticket"
          `;
          const fiscalRow = fiscalRows[0];
          if (!fiscalRow) {
            throw new Error("FISCAL_SEQUENCE_FAILED");
          }
          const fiscalNumber = Number(fiscalRow.n);

          const ticket = await tx.ticket.create({
            data: {
              fiscalNumber,
              orderId: input.orderId,
              cashSessionId: input.cashSessionId,
              totalHt: totals.totalHt,
              totalVat: totals.totalVat,
              totalTtc: totals.totalTtc,
              vatBreakdown: totals.byVatRate,
              ...(input.provisionalNumber
                ? { provisionalNumber: input.provisionalNumber }
                : {}),
            },
          });

          const voucherTokens = new Set(
            uniqueVoucherTokensFromLines(order.lines),
          );
          for (const p of input.payments) {
            const token = p.voucherPublicToken?.trim();
            if (p.method === "VOUCHER" && token) {
              voucherTokens.add(token);
            }
          }

          const redeemedAt = new Date();
          const voucherIdByToken = new Map<string, string>();
          for (const token of voucherTokens) {
            const redeemed = await redeemVoucherInTx(
              tx,
              token,
              ticket.id,
              redeemedAt,
            );
            voucherIdByToken.set(token, redeemed.voucherId);
          }

          const createdPayments = [];
          const tokensPaidAsVoucher = new Set<string>();
          for (const p of input.payments) {
            const token = p.voucherPublicToken?.trim();
            const voucherId =
              p.method === "VOUCHER" && token
                ? (voucherIdByToken.get(token) ?? null)
                : null;
            if (token && voucherId) {
              tokensPaidAsVoucher.add(token);
            }
            const payment = await tx.payment.create({
              data: {
                ticketId: ticket.id,
                orderId: input.orderId,
                method: p.method,
                amount: p.amount,
                reference: p.reference ?? null,
                idempotencyKey: p.idempotencyKey,
                voucherId,
              },
            });
            createdPayments.push(payment);
          }

          for (const [token, voucherId] of voucherIdByToken) {
            if (tokensPaidAsVoucher.has(token)) continue;
            const payment = await tx.payment.create({
              data: {
                ticketId: ticket.id,
                orderId: input.orderId,
                method: "VOUCHER",
                amount: 0,
                idempotencyKey: `voucher:${ticket.id}:${voucherId}`,
                voucherId,
              },
            });
            createdPayments.push(payment);
          }

          await tx.order.update({
            where: { id: input.orderId },
            data: {
              status: "PAID",
              version: { increment: 1 },
              ...(companyAccountAmount > 0 ? { onCompanyAccount: true } : {}),
            },
          });

          if (order.tableId) {
            await freeTableIfIdle(tx, order.tableId);
          }

          let loyaltyResult = {
            credited: 0,
            rewardsIssued: 0,
          };
          if (order.customerId) {
            const loyalty = await applyLoyaltyForPaidTicket(tx, {
              customerId: order.customerId,
              ticketId: ticket.id,
              lines: order.lines
                .filter((l) => l.status !== "VOIDED")
                .map((l) => ({
                  productId: l.productId,
                  qty: l.qty,
                  unitPrice: l.unitPrice,
                  paidByVoucher:
                    linePaidByVoucher(l.options) || l.unitPrice === 0,
                })),
            });
            loyaltyResult = {
              credited: loyalty.credited,
              rewardsIssued: loyalty.rewardsIssued,
            };
            if (
              loyalty.rewardsIssued > 0 &&
              loyalty.notifyPhone &&
              loyalty.rewardExpiresAt
            ) {
              loyaltyNotifyBox.current = {
                phone: loyalty.notifyPhone,
                count: loyalty.rewardsIssued,
                expires: loyalty.rewardExpiresAt.toISOString().slice(0, 10),
              };
            }
          }

          const loyaltyHint =
            loyaltyResult.rewardsIssued > 0
              ? `Fidélité : +${loyaltyResult.credited} · ${loyaltyResult.rewardsIssued} bon(s)`
              : loyaltyResult.credited > 0
                ? `Fidélité : +${loyaltyResult.credited}`
                : null;

          const print = await createReceiptPrintJob(tx, {
            ticketId: ticket.id,
            loyaltyHint,
            cashierId: input.actorId,
            openDrawer: paymentsIncludeCash(createdPayments),
          });

          posEvents.publish({
            type: "order.updated",
            payload: { orderId: input.orderId, status: "PAID" },
          });
          posEvents.publish({
            type: "session.updated",
            payload: { cashSessionId: input.cashSessionId },
          });

          return {
            ticketId: ticket.id,
            fiscalNumber,
            orderId: input.orderId,
            totalTtc: totals.totalTtc,
            payments: createdPayments.map((cp) => ({
              id: cp.id,
              method: cp.method,
              amount: cp.amount,
              idempotencyKey: cp.idempotencyKey,
            })),
            loyalty: loyaltyResult,
            print,
          };
        },
        { isolationLevel: "ReadCommitted" },
      );

      const notify = loyaltyNotifyBox.current;
      if (notify) {
        const sender = new QueuedWhatsAppSender(db);
        const tmpl = await db.messageTemplate.findUnique({
          where: { key: "loyalty.reward" },
        });
        const body = tmpl
          ? renderTemplate(tmpl.body, {
              count: String(notify.count),
              expires: notify.expires,
            })
          : `Félicitations ! ${notify.count} bon(s) buffet.`;
        await sender.enqueue({
          phone: notify.phone,
          body,
          priority: WhatsAppPriority.LOYALTY,
          templateKey: "loyalty.reward",
        });
      }

      await audit(
        {
          actorId: input.actorId,
          deviceId: input.deviceId ?? null,
          ip: input.ip ?? null,
          action: "payment.collected",
          entityType: "Ticket",
          entityId: result.ticketId,
          after: {
            orderId: result.orderId,
            fiscalNumber: result.fiscalNumber,
            totalTtc: result.totalTtc,
            loyalty: result.loyalty,
          },
        },
        db,
      );
      invalidateStatsCache();
      return result;
    } catch (error) {
      lastError = error;
      const message = error instanceof Error ? error.message : String(error);
      if (!/serialize|write conflict|deadlock/i.test(message)) {
        throw error;
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("PAYMENT_RETRY_EXHAUSTED");
}
