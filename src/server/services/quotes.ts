import type { Prisma, PrismaClient, QuoteStatus } from "@prisma/client";
import { getEnv } from "@/lib/env";
import { normalizePhone } from "@/lib/phone";
import { computeOrderTotals } from "@/server/domain/order-totals";
import { signQuoteLink, verifyQuoteLink } from "@/server/domain/quote-link";
import { renderTemplate } from "@/server/domain/template-render";
import { WhatsAppPriority } from "@/server/domain/whatsapp-priority";
import { QueuedWhatsAppSender } from "@/server/services/whatsapp";

export type QuoteLineInput = {
  label: string;
  productId?: string;
  qty: number;
  unitPrice: number;
  vatRateBp: number;
};

const quoteInclude = {
  lines: { orderBy: { sortOrder: "asc" as const } },
  company: {
    select: { id: true, legalName: true, deletedAt: true },
  },
} satisfies Prisma.QuoteInclude;

function totalsFromLines(lines: QuoteLineInput[]) {
  return computeOrderTotals({
    lines: lines.map((l, index) => ({
      id: `q-${index}`,
      qty: l.qty,
      unitPriceTtc: l.unitPrice,
      vatRateBp: l.vatRateBp,
    })),
  });
}

export async function createQuote(
  db: PrismaClient,
  input: {
    companyId: string;
    validUntil: Date;
    lines: QuoteLineInput[];
    notes?: string;
    createdById: string;
  },
) {
  if (input.lines.length === 0) {
    throw new Error("BAD_REQUEST");
  }
  const company = await db.company.findFirst({
    where: { id: input.companyId, deletedAt: null },
  });
  if (!company) {
    throw new Error("NOT_FOUND");
  }
  const totals = totalsFromLines(input.lines);
  const primaryVat = input.lines[0]?.vatRateBp ?? 1925;

  return db.quote.create({
    data: {
      companyId: input.companyId,
      validUntil: input.validUntil,
      notes: input.notes?.trim() || null,
      totalHt: totals.totalHt,
      totalVat: totals.totalVat,
      totalTtc: totals.totalTtc,
      vatRateBps: primaryVat,
      createdById: input.createdById,
      lines: {
        create: input.lines.map((l, sortOrder) => ({
          label: l.label.trim(),
          productId: l.productId ?? null,
          qty: l.qty,
          unitPrice: l.unitPrice,
          vatRateBp: l.vatRateBp,
          sortOrder,
        })),
      },
    },
    include: quoteInclude,
  });
}

export async function updateQuoteDraft(
  db: PrismaClient,
  input: {
    quoteId: string;
    validUntil?: Date;
    lines?: QuoteLineInput[];
    notes?: string | null;
  },
) {
  const quote = await db.quote.findUnique({
    where: { id: input.quoteId },
    include: { company: true, lines: { orderBy: { sortOrder: "asc" } } },
  });
  if (!quote || quote.company.deletedAt) {
    throw new Error("NOT_FOUND");
  }
  if (quote.status !== "DRAFT" && quote.status !== "SENT") {
    throw new Error("QUOTE_NOT_EDITABLE");
  }

  if (input.lines && input.lines.length === 0) {
    throw new Error("BAD_REQUEST");
  }

  const mappedLines: QuoteLineInput[] = input.lines
    ? input.lines
    : quote.lines.map((l) => ({
        label: l.label,
        ...(l.productId ? { productId: l.productId } : {}),
        qty: l.qty,
        unitPrice: l.unitPrice,
        vatRateBp: l.vatRateBp,
      }));

  const totals = totalsFromLines(mappedLines);

  return db.$transaction(async (tx) => {
    if (input.lines) {
      await tx.quoteLine.deleteMany({ where: { quoteId: input.quoteId } });
      await tx.quoteLine.createMany({
        data: input.lines.map((l, sortOrder) => ({
          quoteId: input.quoteId,
          label: l.label.trim(),
          productId: l.productId ?? null,
          qty: l.qty,
          unitPrice: l.unitPrice,
          vatRateBp: l.vatRateBp,
          sortOrder,
        })),
      });
    }
    return tx.quote.update({
      where: { id: input.quoteId },
      data: {
        ...(input.validUntil !== undefined
          ? { validUntil: input.validUntil }
          : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
        // Une révision d’un devis déjà envoyé repasse en brouillon.
        status: "DRAFT",
        sentAt: null,
        totalHt: totals.totalHt,
        totalVat: totals.totalVat,
        totalTtc: totals.totalTtc,
        version: { increment: 1 },
      },
      include: quoteInclude,
    });
  });
}

export async function sendQuote(
  db: PrismaClient,
  input: { quoteId: string; contactPhone?: string },
) {
  const quote = await db.quote.findUnique({
    where: { id: input.quoteId },
    include: {
      company: {
        include: {
          contacts: { orderBy: { isPrimary: "desc" } },
        },
      },
    },
  });
  if (!quote || quote.company.deletedAt) {
    throw new Error("NOT_FOUND");
  }
  if (quote.status !== "DRAFT" && quote.status !== "SENT") {
    throw new Error("QUOTE_NOT_SENDABLE");
  }

  let phone: string | null = null;
  if (input.contactPhone) {
    phone = normalizePhone(input.contactPhone);
  } else {
    const primary =
      quote.company.contacts.find((c) => c.isPrimary) ??
      quote.company.contacts[0];
    phone = primary?.phone ?? null;
  }
  if (!phone) {
    throw new Error("NO_CONTACT_PHONE");
  }

  const env = getEnv();
  const token = signQuoteLink(quote.id, env.AUTH_SECRET);
  const link = `${env.APP_URL}/c/devis/${encodeURIComponent(token)}`;

  const updated = await db.quote.update({
    where: { id: quote.id },
    data: { status: "SENT", sentAt: new Date() },
    include: quoteInclude,
  });

  const sender = new QueuedWhatsAppSender(db);
  const tmpl = await db.messageTemplate.findUnique({
    where: { key: "quote.send" },
  });
  const body = tmpl
    ? renderTemplate(tmpl.body, {
        company: quote.company.legalName,
        link,
        total: String(quote.totalTtc),
      })
    : `Devis ${quote.company.legalName} : ${quote.totalTtc} XAF. Consultez : ${link}`;

  await sender.enqueue({
    phone,
    body,
    priority: WhatsAppPriority.TRANSACTIONAL,
    templateKey: "quote.send",
    variables: { link, company: quote.company.legalName },
  });

  return { quote: updated, token };
}

export async function getQuote(db: PrismaClient, quoteId: string) {
  const quote = await db.quote.findUnique({
    where: { id: quoteId },
    include: quoteInclude,
  });
  if (!quote || quote.company.deletedAt) {
    throw new Error("NOT_FOUND");
  }
  return quote;
}

export async function listQuotes(
  db: PrismaClient,
  input?: { companyId?: string; status?: QuoteStatus },
) {
  return db.quote.findMany({
    where: {
      ...(input?.companyId ? { companyId: input.companyId } : {}),
      ...(input?.status ? { status: input.status } : {}),
      company: { deletedAt: null },
    },
    orderBy: { createdAt: "desc" },
    include: quoteInclude,
    take: 100,
  });
}

async function acceptQuoteCore(
  db: PrismaClient,
  quoteId: string,
  reservation?: {
    date: Date;
    slot: string;
    covers: number;
    status: "TENTATIVE" | "CONFIRMED";
  },
) {
  const quote = await db.quote.findUnique({
    where: { id: quoteId },
    include: { company: true, reservation: true },
  });
  if (!quote || quote.company.deletedAt) {
    throw new Error("NOT_FOUND");
  }
  if (quote.status !== "SENT" && quote.status !== "DRAFT") {
    throw new Error("QUOTE_NOT_ACCEPTABLE");
  }
  if (quote.validUntil.getTime() < Date.now()) {
    await db.quote.update({
      where: { id: quoteId },
      data: { status: "EXPIRED" },
    });
    throw new Error("QUOTE_EXPIRED");
  }

  return db.$transaction(async (tx) => {
    const updated = await tx.quote.update({
      where: { id: quoteId },
      data: { status: "ACCEPTED", acceptedAt: new Date() },
      include: quoteInclude,
    });

    if (reservation && !quote.reservation) {
      await tx.reservation.create({
        data: {
          companyId: quote.companyId,
          quoteId: quote.id,
          date: reservation.date,
          slot: reservation.slot,
          covers: reservation.covers,
          status: reservation.status,
        },
      });
    }
    return updated;
  });
}

export async function acceptQuote(
  db: PrismaClient,
  input: {
    quoteId: string;
    date?: Date;
    slot?: string;
    covers?: number;
  },
) {
  const reservation =
    input.date && input.slot && input.covers
      ? {
          date: input.date,
          slot: input.slot,
          covers: input.covers,
          status: "TENTATIVE" as const,
        }
      : undefined;
  return acceptQuoteCore(db, input.quoteId, reservation);
}

export async function acceptQuoteByToken(
  db: PrismaClient,
  token: string,
  reservation?: {
    date: Date;
    slot: string;
    covers: number;
  },
) {
  const verified = verifyQuoteLink(token, getEnv().AUTH_SECRET);
  if (!verified.ok) {
    throw new Error(
      verified.reason === "EXPIRED" ? "QUOTE_EXPIRED" : "INVALID_TOKEN",
    );
  }
  const res = reservation
    ? { ...reservation, status: "TENTATIVE" as const }
    : undefined;
  return acceptQuoteCore(db, verified.quoteId, res);
}

export async function acceptQuotePublic(
  db: PrismaClient,
  input: {
    token: string;
    date: Date;
    slot: string;
    covers: number;
  },
) {
  const verified = verifyQuoteLink(input.token, getEnv().AUTH_SECRET);
  if (!verified.ok) {
    throw new Error(
      verified.reason === "EXPIRED" ? "QUOTE_EXPIRED" : "INVALID_TOKEN",
    );
  }
  return acceptQuoteCore(db, verified.quoteId, {
    date: input.date,
    slot: input.slot,
    covers: input.covers,
    status: "CONFIRMED",
  });
}

export async function refuseQuote(db: PrismaClient, quoteId: string) {
  const quote = await db.quote.findUnique({ where: { id: quoteId } });
  if (!quote) {
    throw new Error("NOT_FOUND");
  }
  if (quote.status !== "SENT") {
    throw new Error("QUOTE_NOT_REFUSABLE");
  }
  return db.quote.update({
    where: { id: quoteId },
    data: { status: "REFUSED" },
    include: quoteInclude,
  });
}

export async function getQuoteByPublicToken(db: PrismaClient, token: string) {
  const verified = verifyQuoteLink(token, getEnv().AUTH_SECRET);
  if (!verified.ok) {
    throw new Error(
      verified.reason === "EXPIRED" ? "QUOTE_EXPIRED" : "INVALID_TOKEN",
    );
  }
  const quote = await getQuote(db, verified.quoteId);
  if (quote.status === "DRAFT") {
    throw new Error("QUOTE_NOT_AVAILABLE");
  }
  return quote;
}
