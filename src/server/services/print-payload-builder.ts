import type { Prisma, PrismaClient } from "@prisma/client";
import { getEnv } from "@/lib/env";
import {
  additionTableLabel,
  assembleAdditionPayload,
  assembleReportZPayload,
  assembleTicketPayload,
  assembleVoucherTicketPayload,
  type BrandingForPrint,
  type ReportZPayload,
  type TicketPayload,
} from "@/server/domain/print-payload";
import { getCustomerLoyaltyBalance } from "@/server/services/loyalty";
import { loadLogoDataUrl, loadLogoRaster } from "@/server/services/logo-raster";
import { mapOrderToTotals } from "@/server/services/orders";

type DbClient = PrismaClient | Prisma.TransactionClient;

async function loadBranding(db: DbClient): Promise<{
  branding: BrandingForPrint;
  logoMonoUrl: string | null;
  logoUrl: string | null;
}> {
  const settings = await db.settings.findUnique({ where: { id: "default" } });
  return {
    branding: {
      restaurantName: settings?.name ?? "MyQuickPOS",
      legalName: settings?.legalName ?? null,
      niu: settings?.niu ?? null,
      address: settings?.address ?? null,
      receiptFooter: settings?.receiptFooter ?? null,
    },
    logoMonoUrl: settings?.logoMonoUrl ?? null,
    logoUrl: settings?.logoUrl ?? null,
  };
}

function customerQrUrl(): string {
  try {
    return new URL("/c", getEnv().APP_URL).toString();
  } catch {
    return "http://localhost:3000/c";
  }
}

function trimmedName(
  value: string | null | undefined,
  max: number,
): string | null {
  const trimmed = value?.trim() ?? "";
  return trimmed ? trimmed.slice(0, max) : null;
}

function customerReceiptName(customer: {
  firstName: string | null;
  lastName: string | null;
}): string | null {
  const name = `${customer.firstName ?? ""} ${customer.lastName ?? ""}`.trim();
  return name ? name.slice(0, 120) : null;
}

async function resolveCashierId(
  db: DbClient,
  ticketId: string,
  sessionOpenedBy: string,
  cashierId?: string | null,
): Promise<string> {
  if (cashierId) return cashierId;
  const collected = await db.auditLog.findFirst({
    where: {
      action: "payment.collected",
      entityType: "Ticket",
      entityId: ticketId,
    },
    orderBy: { createdAt: "desc" },
    select: { actorId: true },
  });
  return collected?.actorId ?? sessionOpenedBy;
}

export async function buildTicketPrintPayload(
  db: DbClient,
  ticketId: string,
  options?: {
    duplicate?: boolean;
    loyaltyHint?: string | null;
    cashierId?: string | null;
  },
): Promise<TicketPayload> {
  const ticket = await db.ticket.findUnique({
    where: { id: ticketId },
    include: {
      payments: true,
      cashSession: { select: { openedBy: true } },
      order: {
        include: {
          lines: { include: { product: { select: { name: true } } } },
        },
      },
    },
  });
  if (!ticket) {
    throw new Error("TICKET_NOT_FOUND");
  }

  let customerNumber: string | null = null;
  let customerName: string | null = null;
  let loyaltyPoints: number | null = null;
  if (ticket.order.customerId) {
    const customer = await db.customer.findUnique({
      where: { id: ticket.order.customerId },
      select: {
        customerNumber: true,
        firstName: true,
        lastName: true,
        anonymizedAt: true,
      },
    });
    if (customer && !customer.anonymizedAt) {
      customerNumber = customer.customerNumber ?? null;
      customerName = customerReceiptName(customer);
      const loyalty = await getCustomerLoyaltyBalance(
        db,
        ticket.order.customerId,
      );
      loyaltyPoints = loyalty.balance;
    }
  }

  const cashierId = await resolveCashierId(
    db,
    ticket.id,
    ticket.cashSession.openedBy,
    options?.cashierId,
  );
  const [waiter, cashier] = await Promise.all([
    db.user.findUnique({
      where: { id: ticket.order.waiterId },
      select: { firstName: true },
    }),
    db.user.findUnique({
      where: { id: cashierId },
      select: { lastName: true },
    }),
  ]);

  const { branding, logoMonoUrl, logoUrl } = await loadBranding(db);
  const [logoRaster, logoDataUrl] = await Promise.all([
    loadLogoRaster(logoMonoUrl, { db }),
    loadLogoDataUrl(logoUrl, { db }),
  ]);

  return assembleTicketPayload({
    branding,
    fiscalNumber: ticket.fiscalNumber,
    lines: ticket.order.lines.map((l) => ({
      qty: l.qty,
      name: l.product.name,
      unitPrice: l.unitPrice,
      status: l.status,
    })),
    totalHt: ticket.totalHt,
    totalVat: ticket.totalVat,
    totalTtc: ticket.totalTtc,
    payments: ticket.payments.map((p) => ({
      method: p.method,
      amount: p.amount,
      reference: p.reference,
    })),
    customerNumber,
    customerName,
    loyaltyPoints,
    waiterFirstName: trimmedName(waiter?.firstName, 60),
    cashierLastName: trimmedName(cashier?.lastName, 60),
    loyaltyHint: options?.loyaltyHint ?? null,
    qrUrl: customerQrUrl(),
    duplicate: options?.duplicate === true,
    logoRaster,
    logoDataUrl,
  });
}

export async function buildAdditionPrintPayload(
  db: DbClient,
  orderId: string,
): Promise<TicketPayload> {
  const order = await db.order.findUnique({
    where: { id: orderId },
    include: {
      lines: { include: { product: { select: { name: true } } } },
      discounts: true,
      table: { select: { number: true } },
    },
  });
  if (!order) {
    throw new Error("ORDER_NOT_FOUND");
  }
  if (order.status === "PAID") {
    throw new Error("ORDER_ALREADY_PAID");
  }
  if (order.status !== "OPEN" && order.status !== "SENT") {
    throw new Error("ORDER_NOT_PRINTABLE");
  }

  const totals = mapOrderToTotals(order);
  if (totals.totalTtc <= 0) {
    throw new Error("NOTHING_TO_PRINT");
  }

  let customerNumber: string | null = null;
  let customerName: string | null = null;
  if (order.customerId) {
    const customer = await db.customer.findUnique({
      where: { id: order.customerId },
      select: {
        customerNumber: true,
        firstName: true,
        lastName: true,
        anonymizedAt: true,
      },
    });
    if (customer && !customer.anonymizedAt) {
      customerNumber = customer.customerNumber ?? null;
      customerName = customerReceiptName(customer);
    }
  }

  const waiter = await db.user.findUnique({
    where: { id: order.waiterId },
    select: { firstName: true },
  });

  const { branding, logoMonoUrl, logoUrl } = await loadBranding(db);
  const [logoRaster, logoDataUrl] = await Promise.all([
    loadLogoRaster(logoMonoUrl, { db }),
    loadLogoDataUrl(logoUrl, { db }),
  ]);

  return assembleAdditionPayload({
    branding,
    tableLabel: additionTableLabel({
      tableNumber: order.table?.number ?? null,
      partyLabel: order.partyLabel,
      barAccountName: order.barAccountName,
    }),
    lines: order.lines.map((l) => ({
      qty: l.qty,
      name: l.product.name,
      unitPrice: l.unitPrice,
      status: l.status,
    })),
    totalHt: totals.totalHt,
    totalVat: totals.totalVat,
    totalTtc: totals.totalTtc,
    customerNumber,
    customerName,
    waiterFirstName: trimmedName(waiter?.firstName, 60),
    logoRaster,
    logoDataUrl,
  });
}

export async function buildVoucherPrintPayload(
  db: DbClient,
  input: {
    fiscalNumber: number;
    productName: string;
    quantity: number;
    unitPrice: number;
    totalTtc: number;
    totalHt: number;
    totalVat: number;
    voucherTokens: string[];
  },
): Promise<TicketPayload> {
  const { branding, logoMonoUrl, logoUrl } = await loadBranding(db);
  const [logoRaster, logoDataUrl] = await Promise.all([
    loadLogoRaster(logoMonoUrl, { db }),
    loadLogoDataUrl(logoUrl, { db }),
  ]);
  return assembleVoucherTicketPayload({
    branding,
    fiscalNumber: input.fiscalNumber,
    productName: input.productName,
    quantity: input.quantity,
    unitPrice: input.unitPrice,
    totalTtc: input.totalTtc,
    totalHt: input.totalHt,
    totalVat: input.totalVat,
    voucherTokens: input.voucherTokens,
    logoRaster,
    logoDataUrl,
  });
}

async function staffDisplayName(
  db: DbClient,
  userId: string | null | undefined,
): Promise<string | null> {
  if (!userId) return null;
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { firstName: true, lastName: true },
  });
  if (!user) return null;
  const name = `${user.firstName ?? ""} ${user.lastName ?? ""}`.trim();
  return name ? name.slice(0, 80) : null;
}

export async function buildReportZPrintPayload(
  db: DbClient,
  report: {
    sessionId: string;
    openedAt: Date | string;
    closedAt?: Date | string | null;
    openingFloat: number;
    ticketCount: number;
    totalHt?: number;
    totalVat?: number;
    totalTtc: number;
    discountTotal: number;
    voidLineCount: number;
    byMethod: Record<string, number>;
    expectedCash: number;
    countedCash?: number | null;
    variance?: number | null;
    openedBy?: string | null;
    closedBy?: string | null;
  },
): Promise<ReportZPayload> {
  const { branding } = await loadBranding(db);
  const toIso = (d: Date | string) =>
    typeof d === "string" ? d : d.toISOString();
  const session = await db.cashSession.findUnique({
    where: { id: report.sessionId },
    select: {
      openedBy: true,
      closedBy: true,
      tickets: { select: { totalHt: true, totalVat: true } },
    },
  });
  const openedByName = await staffDisplayName(
    db,
    report.openedBy ?? session?.openedBy,
  );
  const closedByName = await staffDisplayName(
    db,
    report.closedBy ?? session?.closedBy,
  );
  const totalHt =
    report.totalHt ??
    session?.tickets.reduce((sum, ticket) => sum + ticket.totalHt, 0);
  const totalVat =
    report.totalVat ??
    session?.tickets.reduce((sum, ticket) => sum + ticket.totalVat, 0);
  return assembleReportZPayload({
    branding,
    sessionId: report.sessionId,
    openedAt: toIso(report.openedAt),
    closedAt: report.closedAt ? toIso(report.closedAt) : null,
    openedByName,
    closedByName,
    openingFloat: report.openingFloat,
    ticketCount: report.ticketCount,
    totalHt: totalHt ?? null,
    totalVat: totalVat ?? null,
    totalTtc: report.totalTtc,
    discountTotal: report.discountTotal,
    voidLineCount: report.voidLineCount,
    byMethod: report.byMethod,
    expectedCash: report.expectedCash,
    countedCash: report.countedCash ?? null,
    variance: report.variance ?? null,
  });
}
