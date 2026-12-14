"use server";

import { z } from "zod";
import { createAction } from "@/lib/action";
import { prisma } from "@/lib/db";
import { Permission } from "@/lib/rbac";
import { buildActionContext } from "@/lib/session";
import { sendManualReminder } from "@/server/services/invoice-reminders";
import { buildInvoicePdfBuffer } from "@/server/services/invoice-pdf";
import {
  agingReportToCsv,
  collectInvoicePayment,
  convertQuoteToInvoice,
  getAgingReport,
  getInvoice,
  issueCreditNote,
  issueDepositInvoice,
  issueFinalInvoice,
  issueGroupedInvoice,
  listInvoices,
} from "@/server/services/invoices";

export const listInvoicesAction = createAction({
  name: "listInvoices",
  permission: Permission.INVOICE_ISSUE,
  schema: z
    .object({
      companyId: z.string().min(1).optional(),
      status: z
        .enum(["ISSUED", "PARTIALLY_PAID", "PAID", "OVERDUE", "CANCELLED"])
        .optional(),
      type: z.enum(["DEPOSIT", "FINAL", "GROUPED", "CREDIT_NOTE"]).optional(),
      search: z.string().max(80).optional(),
      openOnly: z.boolean().optional(),
      take: z.number().int().min(1).max(100).optional(),
      skip: z.number().int().min(0).optional(),
    })
    .strict(),
  getContext: buildActionContext,
  handler: async (input) =>
    listInvoices(prisma, {
      ...(input.companyId ? { companyId: input.companyId } : {}),
      ...(input.status ? { status: input.status } : {}),
      ...(input.type ? { type: input.type } : {}),
      ...(input.search ? { search: input.search } : {}),
      ...(input.openOnly !== undefined ? { openOnly: input.openOnly } : {}),
      ...(input.take !== undefined ? { take: input.take } : {}),
      ...(input.skip !== undefined ? { skip: input.skip } : {}),
    }),
});

export const getInvoiceAction = createAction({
  name: "getInvoice",
  permission: Permission.INVOICE_ISSUE,
  schema: z.object({ invoiceId: z.string().min(1) }).strict(),
  getContext: buildActionContext,
  handler: async (input) => getInvoice(prisma, input.invoiceId),
});

export const getAgingReportAction = createAction({
  name: "getAgingReport",
  permission: Permission.INVOICE_ISSUE,
  schema: z.object({}).strict(),
  getContext: buildActionContext,
  handler: async () => getAgingReport(prisma),
});

export const issueDepositInvoiceAction = createAction({
  name: "issueDepositInvoice",
  permission: Permission.INVOICE_ISSUE,
  auditAction: "invoice.issue_deposit",
  schema: z
    .object({
      companyId: z.string().min(1),
      totalTtc: z.number().int().min(1),
      pct: z.number().min(1).max(100),
      quoteId: z.string().min(1).optional(),
      dueDate: z.coerce.date().optional(),
    })
    .strict(),
  getContext: buildActionContext,
  handler: async (input, ctx) =>
    issueDepositInvoice(prisma, {
      companyId: input.companyId,
      totalTtc: input.totalTtc,
      pct: input.pct,
      createdById: ctx.user.id,
      ...(input.quoteId ? { quoteId: input.quoteId } : {}),
      ...(input.dueDate ? { dueDate: input.dueDate } : {}),
    }),
});

export const issueFinalInvoiceAction = createAction({
  name: "issueFinalInvoice",
  permission: Permission.INVOICE_ISSUE,
  auditAction: "invoice.issue_final",
  schema: z
    .object({
      companyId: z.string().min(1),
      totalTtc: z.number().int().min(1),
      depositInvoiceIds: z.array(z.string().min(1)).min(1),
      quoteId: z.string().min(1).optional(),
    })
    .strict(),
  getContext: buildActionContext,
  handler: async (input, ctx) =>
    issueFinalInvoice(prisma, {
      companyId: input.companyId,
      totalTtc: input.totalTtc,
      depositInvoiceIds: input.depositInvoiceIds,
      createdById: ctx.user.id,
      ...(input.quoteId ? { quoteId: input.quoteId } : {}),
    }),
});

export const issueGroupedInvoiceAction = createAction({
  name: "issueGroupedInvoice",
  permission: Permission.INVOICE_ISSUE,
  auditAction: "invoice.issue_grouped",
  schema: z
    .object({
      companyId: z.string().min(1),
      from: z.coerce.date(),
      to: z.coerce.date(),
    })
    .strict(),
  getContext: buildActionContext,
  handler: async (input, ctx) =>
    issueGroupedInvoice(prisma, {
      companyId: input.companyId,
      from: input.from,
      to: input.to,
      createdById: ctx.user.id,
    }),
});

export const issueCreditNoteAction = createAction({
  name: "issueCreditNote",
  permission: Permission.INVOICE_ISSUE,
  auditAction: "invoice.credit_note",
  schema: z
    .object({
      invoiceId: z.string().min(1),
      reason: z.string().min(3).max(500),
    })
    .strict(),
  getContext: buildActionContext,
  handler: async (input, ctx) =>
    issueCreditNote(prisma, {
      invoiceId: input.invoiceId,
      reason: input.reason,
      createdById: ctx.user.id,
    }),
});

export const collectInvoicePaymentAction = createAction({
  name: "collectInvoicePayment",
  permission: Permission.INVOICE_COLLECT,
  auditAction: "invoice.collect",
  schema: z
    .object({
      invoiceId: z.string().min(1),
      amount: z.number().int().min(1),
      method: z.enum([
        "CASH",
        "CARD",
        "ORANGE_MONEY",
        "MTN_MOMO",
        "COMPANY_ACCOUNT",
      ]),
      reference: z.string().max(120).optional(),
      idempotencyKey: z.string().uuid(),
    })
    .strict(),
  getContext: buildActionContext,
  handler: async (input, ctx) =>
    collectInvoicePayment(prisma, {
      invoiceId: input.invoiceId,
      amount: input.amount,
      method: input.method,
      idempotencyKey: input.idempotencyKey,
      collectedById: ctx.user.id,
      ...(input.reference ? { reference: input.reference } : {}),
    }),
});

export const sendManualReminderAction = createAction({
  name: "sendManualReminder",
  permission: Permission.INVOICE_COLLECT,
  auditAction: "invoice.reminder_manual",
  schema: z.object({ invoiceId: z.string().min(1) }).strict(),
  getContext: buildActionContext,
  handler: async (input) => {
    await sendManualReminder(prisma, input.invoiceId);
    return { ok: true as const };
  },
});

export const exportAgingCsvAction = createAction({
  name: "exportAgingCsv",
  permission: Permission.INVOICE_ISSUE,
  schema: z.object({}).strict(),
  getContext: buildActionContext,
  handler: async () => {
    const report = await getAgingReport(prisma);
    return { csv: agingReportToCsv(report) };
  },
});

export const downloadInvoicePdfAction = createAction({
  name: "downloadInvoicePdf",
  permission: Permission.INVOICE_ISSUE,
  schema: z.object({ invoiceId: z.string().min(1) }).strict(),
  getContext: buildActionContext,
  handler: async (input) => {
    const { buffer, filename } = await buildInvoicePdfBuffer(
      prisma,
      input.invoiceId,
    );
    return { base64: buffer.toString("base64"), filename };
  },
});

export const convertQuoteToInvoiceAction = createAction({
  name: "convertQuoteToInvoice",
  permission: Permission.INVOICE_ISSUE,
  auditAction: "invoice.from_quote",
  schema: z.object({ quoteId: z.string().min(1) }).strict(),
  getContext: buildActionContext,
  handler: async (input, ctx) =>
    convertQuoteToInvoice(prisma, {
      quoteId: input.quoteId,
      createdById: ctx.user.id,
    }),
});
