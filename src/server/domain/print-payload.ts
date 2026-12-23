import { z } from "zod";
import { effectivePartyLabel } from "@/server/domain/party-label";
import { fillReportZMethods } from "@/server/domain/report-z";

export const PrintJobKind = {
  RECEIPT: "RECEIPT",
  DUPLICATE: "DUPLICATE",
  REPORT_Z: "REPORT_Z",
  VOUCHER: "VOUCHER",
  ADDITION: "ADDITION",
} as const;
export type PrintJobKind = (typeof PrintJobKind)[keyof typeof PrintJobKind];

export const PrintJobStatus = {
  PENDING: "PENDING",
  SENT: "SENT",
  FAILED: "FAILED",
} as const;
export type PrintJobStatus =
  (typeof PrintJobStatus)[keyof typeof PrintJobStatus];

export const logoRasterSchema = z
  .object({
    width: z.number().int().positive().max(576),
    height: z.number().int().positive().max(512),
    dataBase64: z.string().min(1).max(200_000),
  })
  .strict();

export type LogoRaster = z.infer<typeof logoRasterSchema>;

export const ticketLineSchema = z
  .object({
    qty: z.number().int().positive(),
    name: z.string().min(1).max(120),
    unitPrice: z.number().int(),
    total: z.number().int(),
  })
  .strict();

export const ticketPaymentSchema = z
  .object({
    method: z.string().min(1).max(40),
    amount: z.number().int().nonnegative(),
    reference: z.string().max(120).optional(),
  })
  .strict();

export const ticketPayloadSchema = z
  .object({
    restaurantName: z.string().min(1).max(120),
    legalName: z.string().max(200).optional(),
    niu: z.string().max(50).optional(),
    address: z.string().max(300).optional(),
    fiscalNumber: z.number().int().nonnegative().optional(),
    lines: z.array(ticketLineSchema).max(200),
    totalHt: z.number().int(),
    totalVat: z.number().int(),
    totalTtc: z.number().int(),
    payments: z.array(ticketPaymentSchema).max(20),
    customerNumber: z.string().max(40).optional(),
    customerName: z.string().max(120).optional(),
    loyaltyPoints: z.number().int().optional(),
    waiterFirstName: z.string().max(60).optional(),
    cashierLastName: z.string().max(60).optional(),
    loyaltyHint: z.string().max(200).optional(),
    qrUrl: z.string().url().optional(),
    duplicate: z.boolean().optional(),
    addition: z.boolean().optional(),
    tableLabel: z.string().min(1).max(80).optional(),
    footer: z.string().max(500).optional(),
    logoRaster: logoRasterSchema.optional(),
    logoDataUrl: z
      .string()
      .regex(/^data:image\/(?:webp|png|svg\+xml);base64,[A-Za-z0-9+/]+=*$/)
      .max(180_000)
      .optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.addition === true) {
      if (value.fiscalNumber !== undefined) {
        ctx.addIssue({
          code: "custom",
          message: "ADDITION_NO_FISCAL_NUMBER",
          path: ["fiscalNumber"],
        });
      }
      if (value.payments.length > 0) {
        ctx.addIssue({
          code: "custom",
          message: "ADDITION_NO_PAYMENTS",
          path: ["payments"],
        });
      }
      return;
    }
    if (value.fiscalNumber === undefined) {
      ctx.addIssue({
        code: "custom",
        message: "FISCAL_NUMBER_REQUIRED",
        path: ["fiscalNumber"],
      });
    }
  });

export type TicketPayload = z.infer<typeof ticketPayloadSchema>;

export const reportZPayloadSchema = z
  .object({
    restaurantName: z.string().min(1).max(120),
    legalName: z.string().max(200).optional(),
    niu: z.string().max(50).optional(),
    address: z.string().max(300).optional(),
    sessionId: z.string().min(1).max(80),
    openedAt: z.string().min(1).max(40),
    closedAt: z.string().min(1).max(40).optional(),
    openedByName: z.string().max(80).optional(),
    closedByName: z.string().max(80).optional(),
    openingFloat: z.number().int(),
    ticketCount: z.number().int().nonnegative(),
    totalHt: z.number().int().optional(),
    totalVat: z.number().int().optional(),
    totalTtc: z.number().int(),
    discountTotal: z.number().int(),
    voidLineCount: z.number().int().nonnegative(),
    byMethod: z.record(z.string(), z.number().int()),
    expectedCash: z.number().int(),
    countedCash: z.number().int().nullable().optional(),
    variance: z.number().int().nullable().optional(),
    footer: z.string().max(500).optional(),
  })
  .strict();

export type ReportZPayload = z.infer<typeof reportZPayloadSchema>;

export type BrandingForPrint = {
  restaurantName: string;
  legalName?: string | null;
  niu?: string | null;
  address?: string | null;
  receiptFooter?: string | null;
};

export type TicketLineForPrint = {
  qty: number;
  name: string;
  unitPrice: number;
  status?: string;
};

export type PaymentForPrint = {
  method: string;
  amount: number;
  reference?: string | null;
};

function printableLines(lines: TicketLineForPrint[]) {
  return lines
    .filter((l) => l.status !== "VOIDED")
    .map((l) => ({
      qty: l.qty,
      name: l.name.slice(0, 120),
      unitPrice: l.unitPrice,
      total: l.qty * l.unitPrice,
    }));
}

function applyBranding(
  payload: TicketPayload,
  branding: BrandingForPrint,
): void {
  if (branding.legalName) {
    payload.legalName = branding.legalName.slice(0, 200);
  }
  if (branding.niu) {
    payload.niu = branding.niu.slice(0, 50);
  }
  if (branding.address) {
    payload.address = branding.address.slice(0, 300);
  }
  if (branding.receiptFooter) {
    payload.footer = branding.receiptFooter.slice(0, 500);
  }
}

/** Table / party / counter label printed on a guest check. */
export function additionTableLabel(input: {
  tableNumber?: number | null;
  partyLabel?: string | null;
  barAccountName?: string | null;
}): string {
  const bar = input.barAccountName?.trim();
  if (bar) return bar.slice(0, 80);
  if (input.tableNumber == null) return "Comptoir";
  const table = `Table ${input.tableNumber}`;
  if (input.partyLabel?.trim()) {
    return `${table} · ${effectivePartyLabel(input.partyLabel)}`.slice(0, 80);
  }
  return table.slice(0, 80);
}

/** Pure assembly of a receipt payload (no I/O). */
export function assembleTicketPayload(input: {
  branding: BrandingForPrint;
  fiscalNumber: number;
  lines: TicketLineForPrint[];
  totalHt: number;
  totalVat: number;
  totalTtc: number;
  payments: PaymentForPrint[];
  customerNumber?: string | null;
  customerName?: string | null;
  loyaltyPoints?: number | null;
  waiterFirstName?: string | null;
  cashierLastName?: string | null;
  loyaltyHint?: string | null;
  qrUrl?: string | null;
  duplicate?: boolean;
  logoRaster?: LogoRaster | null;
  logoDataUrl?: string | null;
}): TicketPayload {
  const payload: TicketPayload = {
    restaurantName: input.branding.restaurantName.slice(0, 120) || "Restaurant",
    fiscalNumber: input.fiscalNumber,
    lines: printableLines(input.lines),
    totalHt: input.totalHt,
    totalVat: input.totalVat,
    totalTtc: input.totalTtc,
    payments: input.payments.map((p) => ({
      method: p.method,
      amount: p.amount,
      ...(p.reference ? { reference: p.reference } : {}),
    })),
  };

  applyBranding(payload, input.branding);
  if (input.customerNumber) {
    payload.customerNumber = input.customerNumber.slice(0, 40);
  }
  if (input.customerName) {
    payload.customerName = input.customerName.slice(0, 120);
  }
  if (input.loyaltyPoints !== undefined && input.loyaltyPoints !== null) {
    payload.loyaltyPoints = input.loyaltyPoints;
  }
  if (input.waiterFirstName) {
    payload.waiterFirstName = input.waiterFirstName.slice(0, 60);
  }
  if (input.cashierLastName) {
    payload.cashierLastName = input.cashierLastName.slice(0, 60);
  }
  if (input.loyaltyHint) {
    payload.loyaltyHint = input.loyaltyHint.slice(0, 200);
  }
  if (input.qrUrl) {
    payload.qrUrl = input.qrUrl;
  }
  if (input.duplicate) {
    payload.duplicate = true;
  }
  if (input.logoRaster) {
    payload.logoRaster = input.logoRaster;
  }
  if (input.logoDataUrl) {
    payload.logoDataUrl = input.logoDataUrl;
  }

  return ticketPayloadSchema.parse(payload);
}

/** Non-fiscal guest check: no ticket number, no payments. */
export function assembleAdditionPayload(input: {
  branding: BrandingForPrint;
  tableLabel: string;
  lines: TicketLineForPrint[];
  totalHt: number;
  totalVat: number;
  totalTtc: number;
  customerNumber?: string | null;
  customerName?: string | null;
  waiterFirstName?: string | null;
  logoRaster?: LogoRaster | null;
  logoDataUrl?: string | null;
}): TicketPayload {
  const payload: TicketPayload = {
    restaurantName: input.branding.restaurantName.slice(0, 120) || "Restaurant",
    addition: true,
    tableLabel: input.tableLabel.slice(0, 80),
    lines: printableLines(input.lines),
    totalHt: input.totalHt,
    totalVat: input.totalVat,
    totalTtc: input.totalTtc,
    payments: [],
  };

  applyBranding(payload, input.branding);
  if (input.customerNumber) {
    payload.customerNumber = input.customerNumber.slice(0, 40);
  }
  if (input.customerName) {
    payload.customerName = input.customerName.slice(0, 120);
  }
  if (input.waiterFirstName) {
    payload.waiterFirstName = input.waiterFirstName.slice(0, 60);
  }
  if (input.logoRaster) {
    payload.logoRaster = input.logoRaster;
  }
  if (input.logoDataUrl) {
    payload.logoDataUrl = input.logoDataUrl;
  }

  return ticketPayloadSchema.parse(payload);
}

export function assembleVoucherTicketPayload(input: {
  branding: BrandingForPrint;
  fiscalNumber: number;
  productName: string;
  quantity: number;
  unitPrice: number;
  totalTtc: number;
  totalHt: number;
  totalVat: number;
  voucherTokens: string[];
  logoRaster?: LogoRaster | null;
  logoDataUrl?: string | null;
}): TicketPayload {
  const masked = input.voucherTokens.map((t) => {
    if (t.length <= 8) return "****";
    return `${t.slice(0, 4)}…${t.slice(-4)}`;
  });
  return assembleTicketPayload({
    branding: input.branding,
    fiscalNumber: input.fiscalNumber,
    lines: [
      {
        qty: input.quantity,
        name: input.productName,
        unitPrice: input.unitPrice,
      },
      ...masked.map((token) => ({
        qty: 1,
        name: `Bon ${token}`,
        unitPrice: 0,
      })),
    ],
    totalHt: input.totalHt,
    totalVat: input.totalVat,
    totalTtc: input.totalTtc,
    payments: [{ method: "CASH", amount: input.totalTtc }],
    logoRaster: input.logoRaster ?? null,
    logoDataUrl: input.logoDataUrl ?? null,
  });
}

export function assembleReportZPayload(input: {
  branding: BrandingForPrint;
  sessionId: string;
  openedAt: string;
  closedAt?: string | null;
  openedByName?: string | null;
  closedByName?: string | null;
  openingFloat: number;
  ticketCount: number;
  totalHt?: number | null;
  totalVat?: number | null;
  totalTtc: number;
  discountTotal: number;
  voidLineCount: number;
  byMethod: Record<string, number>;
  expectedCash: number;
  countedCash?: number | null;
  variance?: number | null;
}): ReportZPayload {
  const payload: ReportZPayload = {
    restaurantName: input.branding.restaurantName.slice(0, 120) || "Restaurant",
    sessionId: input.sessionId,
    openedAt: input.openedAt,
    openingFloat: input.openingFloat,
    ticketCount: input.ticketCount,
    totalTtc: input.totalTtc,
    discountTotal: input.discountTotal,
    voidLineCount: input.voidLineCount,
    byMethod: fillReportZMethods(input.byMethod),
    expectedCash: input.expectedCash,
  };
  if (input.branding.legalName) {
    payload.legalName = input.branding.legalName.slice(0, 200);
  }
  if (input.branding.niu) {
    payload.niu = input.branding.niu.slice(0, 50);
  }
  if (input.branding.address) {
    payload.address = input.branding.address.slice(0, 300);
  }
  if (input.closedAt) {
    payload.closedAt = input.closedAt;
  }
  if (input.openedByName) {
    payload.openedByName = input.openedByName.slice(0, 80);
  }
  if (input.closedByName) {
    payload.closedByName = input.closedByName.slice(0, 80);
  }
  if (input.totalHt !== undefined && input.totalHt !== null) {
    payload.totalHt = input.totalHt;
  }
  if (input.totalVat !== undefined && input.totalVat !== null) {
    payload.totalVat = input.totalVat;
  }
  if (input.countedCash !== undefined && input.countedCash !== null) {
    payload.countedCash = input.countedCash;
  }
  if (input.variance !== undefined && input.variance !== null) {
    payload.variance = input.variance;
  }
  return reportZPayloadSchema.parse(payload);
}

export function paymentsIncludeCash(
  payments: Array<{ method: string }>,
): boolean {
  return payments.some((p) => p.method === "CASH");
}

/** Instruction returned to the caisse browser for the local print-agent. */
export type PrintInstruction = {
  printJobId: string;
  kind: PrintJobKind;
  openDrawer: boolean;
  payload: TicketPayload | ReportZPayload;
};
