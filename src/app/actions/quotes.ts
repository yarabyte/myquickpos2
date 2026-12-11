"use server";

import { z } from "zod";
import { createAction } from "@/lib/action";
import { prisma } from "@/lib/db";
import { Permission } from "@/lib/rbac";
import { buildActionContext } from "@/lib/session";
import { rateLimit } from "@/lib/rate-limit";
import { buildQuotePdfBuffer } from "@/server/services/invoice-pdf";
import {
  acceptQuote,
  acceptQuotePublic,
  createQuote,
  getQuote,
  getQuoteByPublicToken,
  listQuotes,
  refuseQuote,
  sendQuote,
  updateQuoteDraft,
  type QuoteLineInput,
} from "@/server/services/quotes";

const quoteLineSchema = z
  .object({
    label: z.string().min(1).max(200),
    productId: z.string().min(1).optional(),
    qty: z.number().int().min(1).max(999),
    unitPrice: z.number().int().min(0),
    vatRateBp: z.number().int().min(0).max(10_000),
  })
  .strict();

export const listQuotesAction = createAction({
  name: "listQuotes",
  permission: Permission.COMPANY_MANAGE,
  schema: z
    .object({
      companyId: z.string().min(1).optional(),
      status: z
        .enum(["DRAFT", "SENT", "ACCEPTED", "REFUSED", "EXPIRED"])
        .optional(),
    })
    .strict(),
  getContext: buildActionContext,
  handler: async (input) =>
    listQuotes(prisma, {
      ...(input.companyId ? { companyId: input.companyId } : {}),
      ...(input.status ? { status: input.status } : {}),
    }),
});

export const getQuoteAction = createAction({
  name: "getQuote",
  permission: Permission.COMPANY_MANAGE,
  schema: z.object({ quoteId: z.string().min(1) }).strict(),
  getContext: buildActionContext,
  handler: async (input) => getQuote(prisma, input.quoteId),
});

export const createQuoteAction = createAction({
  name: "createQuote",
  permission: Permission.COMPANY_MANAGE,
  auditAction: "quote.create",
  schema: z
    .object({
      companyId: z.string().min(1),
      validUntil: z.coerce.date(),
      lines: z.array(quoteLineSchema).min(1).max(100),
      notes: z.string().max(2000).optional(),
    })
    .strict(),
  getContext: buildActionContext,
  handler: async (input, ctx) =>
    createQuote(prisma, {
      companyId: input.companyId,
      validUntil: input.validUntil,
      lines: input.lines.map(mapQuoteLine),
      createdById: ctx.user.id,
      ...(input.notes !== undefined ? { notes: input.notes } : {}),
    }),
});

function mapQuoteLine(line: z.infer<typeof quoteLineSchema>): QuoteLineInput {
  return {
    label: line.label,
    qty: line.qty,
    unitPrice: line.unitPrice,
    vatRateBp: line.vatRateBp,
    ...(line.productId !== undefined ? { productId: line.productId } : {}),
  };
}

export const updateQuoteDraftAction = createAction({
  name: "updateQuoteDraft",
  permission: Permission.COMPANY_MANAGE,
  auditAction: "quote.update",
  schema: z
    .object({
      quoteId: z.string().min(1),
      validUntil: z.coerce.date().optional(),
      lines: z.array(quoteLineSchema).min(1).max(100).optional(),
      notes: z.string().max(2000).nullable().optional(),
    })
    .strict(),
  getContext: buildActionContext,
  handler: async (input) =>
    updateQuoteDraft(prisma, {
      quoteId: input.quoteId,
      ...(input.validUntil !== undefined
        ? { validUntil: input.validUntil }
        : {}),
      ...(input.lines !== undefined
        ? { lines: input.lines.map(mapQuoteLine) }
        : {}),
      ...(input.notes !== undefined ? { notes: input.notes } : {}),
    }),
});

export const sendQuoteAction = createAction({
  name: "sendQuote",
  permission: Permission.COMPANY_MANAGE,
  auditAction: "quote.send",
  schema: z
    .object({
      quoteId: z.string().min(1),
      contactPhone: z.string().min(5).max(30).optional(),
    })
    .strict(),
  getContext: buildActionContext,
  handler: async (input) =>
    sendQuote(prisma, {
      quoteId: input.quoteId,
      ...(input.contactPhone ? { contactPhone: input.contactPhone } : {}),
    }),
});

export const acceptQuoteAction = createAction({
  name: "acceptQuote",
  permission: Permission.COMPANY_MANAGE,
  auditAction: "quote.accept",
  schema: z
    .object({
      quoteId: z.string().min(1),
      date: z.coerce.date().optional(),
      slot: z.string().max(40).optional(),
      covers: z.number().int().min(1).max(500).optional(),
    })
    .strict(),
  getContext: buildActionContext,
  handler: async (input) =>
    acceptQuote(prisma, {
      quoteId: input.quoteId,
      ...(input.date !== undefined ? { date: input.date } : {}),
      ...(input.slot !== undefined ? { slot: input.slot } : {}),
      ...(input.covers !== undefined ? { covers: input.covers } : {}),
    }),
});

export const refuseQuoteAction = createAction({
  name: "refuseQuote",
  permission: Permission.COMPANY_MANAGE,
  auditAction: "quote.refuse",
  schema: z.object({ quoteId: z.string().min(1) }).strict(),
  getContext: buildActionContext,
  handler: async (input) => refuseQuote(prisma, input.quoteId),
});

export async function getPublicQuote(token: string) {
  try {
    const quote = await getQuoteByPublicToken(
      prisma,
      decodeURIComponent(token),
    );
    return { ok: true as const, quote };
  } catch (error) {
    const code = error instanceof Error ? error.message : "INVALID";
    if (code === "QUOTE_EXPIRED") {
      return { ok: false as const, reason: "EXPIRED" as const };
    }
    return { ok: false as const, reason: "INVALID" as const };
  }
}

const publicAcceptSchema = z
  .object({
    token: z.string().min(10).max(2000),
    date: z.string().min(8).max(30),
    slot: z.string().min(1).max(40),
    covers: z.number().int().min(1).max(500),
  })
  .strict();

export async function acceptPublicQuoteAction(
  raw: unknown,
): Promise<
  | { ok: true }
  | { ok: false; reason: "EXPIRED" | "INVALID" | "RATE_LIMIT" | "ERROR" }
> {
  const parsed = publicAcceptSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, reason: "INVALID" };
  }
  try {
    await rateLimit(`quote-accept:${parsed.data.token.slice(0, 24)}`, 5, 3600);
    await acceptQuotePublic(prisma, {
      token: decodeURIComponent(parsed.data.token),
      date: new Date(parsed.data.date),
      slot: parsed.data.slot,
      covers: parsed.data.covers,
    });
    return { ok: true };
  } catch (error) {
    const code = error instanceof Error ? error.message : "ERROR";
    if (code === "RATE_LIMIT") {
      return { ok: false, reason: "RATE_LIMIT" };
    }
    if (code === "QUOTE_EXPIRED") {
      return { ok: false, reason: "EXPIRED" };
    }
    if (code === "INVALID_TOKEN") {
      return { ok: false, reason: "INVALID" };
    }
    return { ok: false, reason: "ERROR" };
  }
}

export const downloadQuotePdfAction = createAction({
  name: "downloadQuotePdf",
  permission: Permission.COMPANY_MANAGE,
  schema: z.object({ quoteId: z.string().min(1) }).strict(),
  getContext: buildActionContext,
  handler: async (input) => {
    const { buffer, filename } = await buildQuotePdfBuffer(
      prisma,
      input.quoteId,
    );
    return { base64: buffer.toString("base64"), filename };
  },
});
