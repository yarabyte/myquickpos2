import type { Prisma, PrismaClient } from "@prisma/client";
import { getEnv } from "@/lib/env";
import {
  assembleReportZPayload,
  assembleTicketPayload,
  assembleVoucherTicketPayload,
  type BrandingForPrint,
  type ReportZPayload,
  type TicketPayload,
} from "@/server/domain/print-payload";
import { loadLogoDataUrl, loadLogoRaster } from "@/server/services/logo-raster";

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

export async function buildTicketPrintPayload(
  db: DbClient,
  ticketId: string,
  options?: { duplicate?: boolean; loyaltyHint?: string | null },
): Promise<TicketPayload> {
  const ticket = await db.ticket.findUnique({
    where: { id: ticketId },
    include: {
      payments: true,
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
  if (ticket.order.customerId) {
    const customer = await db.customer.findUnique({
      where: { id: ticket.order.customerId },
      select: { customerNumber: true },
    });
    customerNumber = customer?.customerNumber ?? null;
  }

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
    loyaltyHint: options?.loyaltyHint ?? null,
    qrUrl: customerQrUrl(),
    duplicate: options?.duplicate === true,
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

export async function buildReportZPrintPayload(
  db: DbClient,
  report: {
    sessionId: string;
    openedAt: Date | string;
    closedAt?: Date | string | null;
    openingFloat: number;
    ticketCount: number;
    totalTtc: number;
    discountTotal: number;
    voidLineCount: number;
    byMethod: Record<string, number>;
    expectedCash: number;
    countedCash?: number | null;
    variance?: number | null;
  },
): Promise<ReportZPayload> {
  const { branding } = await loadBranding(db);
  const toIso = (d: Date | string) =>
    typeof d === "string" ? d : d.toISOString();
  return assembleReportZPayload({
    branding,
    sessionId: report.sessionId,
    openedAt: toIso(report.openedAt),
    closedAt: report.closedAt ? toIso(report.closedAt) : null,
    openingFloat: report.openingFloat,
    ticketCount: report.ticketCount,
    totalTtc: report.totalTtc,
    discountTotal: report.discountTotal,
    voidLineCount: report.voidLineCount,
    byMethod: report.byMethod,
    expectedCash: report.expectedCash,
    countedCash: report.countedCash ?? null,
    variance: report.variance ?? null,
  });
}
