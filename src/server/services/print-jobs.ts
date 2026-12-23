import type { Prisma, PrismaClient } from "@prisma/client";
import { audit } from "@/lib/audit";
import {
  PrintJobKind,
  PrintJobStatus,
  paymentsIncludeCash,
  type PrintInstruction,
  type ReportZPayload,
  type TicketPayload,
} from "@/server/domain/print-payload";
import {
  buildAdditionPrintPayload,
  buildReportZPrintPayload,
  buildTicketPrintPayload,
  buildVoucherPrintPayload,
} from "@/server/services/print-payload-builder";

type DbClient = PrismaClient | Prisma.TransactionClient;

export type { PrintInstruction };

export async function createPrintJob(
  db: DbClient,
  input: {
    kind: PrintJobKind;
    ticketId?: string | null;
    payload: TicketPayload | ReportZPayload;
    openDrawer?: boolean;
  },
): Promise<PrintInstruction> {
  const job = await db.printJob.create({
    data: {
      kind: input.kind,
      ticketId: input.ticketId ?? null,
      payload: input.payload as Prisma.InputJsonValue,
      status: PrintJobStatus.PENDING,
    },
  });
  return {
    printJobId: job.id,
    kind: input.kind,
    openDrawer: input.openDrawer === true,
    payload: input.payload,
  };
}

export async function createReceiptPrintJob(
  db: DbClient,
  input: {
    ticketId: string;
    loyaltyHint?: string | null;
    cashierId?: string | null;
    openDrawer?: boolean;
  },
): Promise<PrintInstruction> {
  const payload = await buildTicketPrintPayload(db, input.ticketId, {
    loyaltyHint: input.loyaltyHint ?? null,
    cashierId: input.cashierId ?? null,
  });
  return createPrintJob(db, {
    kind: PrintJobKind.RECEIPT,
    ticketId: input.ticketId,
    payload,
    ...(input.openDrawer !== undefined ? { openDrawer: input.openDrawer } : {}),
  });
}

export async function createVoucherPrintJob(
  db: DbClient,
  input: {
    ticketId: string;
    fiscalNumber: number;
    productName: string;
    quantity: number;
    unitPrice: number;
    totalTtc: number;
    totalHt: number;
    totalVat: number;
    voucherTokens: string[];
  },
): Promise<PrintInstruction> {
  const payload = await buildVoucherPrintPayload(db, input);
  return createPrintJob(db, {
    kind: PrintJobKind.VOUCHER,
    ticketId: input.ticketId,
    payload,
    openDrawer: true,
  });
}

export async function createAdditionPrintJob(
  db: DbClient,
  orderId: string,
): Promise<PrintInstruction> {
  const payload = await buildAdditionPrintPayload(db, orderId);
  return createPrintJob(db, {
    kind: PrintJobKind.ADDITION,
    ticketId: null,
    payload,
    openDrawer: false,
  });
}

export async function printAddition(
  db: PrismaClient,
  input: {
    orderId: string;
    actorId: string;
    deviceId?: string | null;
    ip?: string | null;
  },
): Promise<PrintInstruction> {
  const instruction = await createAdditionPrintJob(db, input.orderId);
  const payload = instruction.payload as TicketPayload;
  await audit(
    {
      actorId: input.actorId,
      deviceId: input.deviceId ?? null,
      ip: input.ip ?? null,
      action: "ticket.addition_printed",
      entityType: "Order",
      entityId: input.orderId,
      after: {
        printJobId: instruction.printJobId,
        totalTtc: payload.totalTtc,
        tableLabel: payload.tableLabel ?? null,
      },
    },
    db,
  );
  return instruction;
}

export async function createReportZPrintJob(
  db: DbClient,
  report: Parameters<typeof buildReportZPrintPayload>[1],
): Promise<PrintInstruction> {
  const payload = await buildReportZPrintPayload(db, report);
  return createPrintJob(db, {
    kind: PrintJobKind.REPORT_Z,
    ticketId: null,
    payload,
    openDrawer: false,
  });
}

export async function reprintTicket(
  db: PrismaClient,
  input: {
    ticketId: string;
    actorId: string;
    deviceId?: string | null;
    ip?: string | null;
  },
): Promise<PrintInstruction> {
  const ticket = await db.ticket.findUnique({
    where: { id: input.ticketId },
    include: { payments: true },
  });
  if (!ticket) {
    throw new Error("TICKET_NOT_FOUND");
  }

  const payload = await buildTicketPrintPayload(db, input.ticketId, {
    duplicate: true,
  });
  const instruction = await createPrintJob(db, {
    kind: PrintJobKind.DUPLICATE,
    ticketId: input.ticketId,
    payload,
    openDrawer: paymentsIncludeCash(ticket.payments),
  });

  await audit(
    {
      actorId: input.actorId,
      deviceId: input.deviceId ?? null,
      ip: input.ip ?? null,
      action: "ticket.reprint",
      entityType: "Ticket",
      entityId: input.ticketId,
      after: {
        printJobId: instruction.printJobId,
        fiscalNumber: ticket.fiscalNumber,
      },
    },
    db,
  );

  return instruction;
}

export async function ackPrintJob(
  db: PrismaClient,
  input: { printJobId: string },
): Promise<{ ok: true } | { ok: false; reason: "NOT_FOUND" | "ALREADY_SENT" }> {
  const job = await db.printJob.findUnique({ where: { id: input.printJobId } });
  if (!job) {
    return { ok: false, reason: "NOT_FOUND" };
  }
  if (job.status === PrintJobStatus.SENT) {
    return { ok: false, reason: "ALREADY_SENT" };
  }
  await db.printJob.update({
    where: { id: input.printJobId },
    data: {
      status: PrintJobStatus.SENT,
      sentAt: new Date(),
      attempts: { increment: 1 },
    },
  });
  return { ok: true };
}

export async function failPrintJob(
  db: PrismaClient,
  input: { printJobId: string },
): Promise<{ ok: true } | { ok: false; reason: "NOT_FOUND" }> {
  const job = await db.printJob.findUnique({ where: { id: input.printJobId } });
  if (!job) {
    return { ok: false, reason: "NOT_FOUND" };
  }
  await db.printJob.update({
    where: { id: input.printJobId },
    data: {
      status: PrintJobStatus.FAILED,
      attempts: { increment: 1 },
    },
  });
  return { ok: true };
}
