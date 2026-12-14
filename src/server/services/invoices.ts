import type {
  InvoiceStatus,
  InvoiceType,
  PaymentMethod,
  Prisma,
  PrismaClient,
} from "@prisma/client";
import type { Money } from "@/lib/money";
import { assertMoney } from "@/lib/money";
import {
  canAcceptPayment,
  depositAmount,
  finalInvoice,
  invoiceBalance,
  invoiceStatus,
  agingBuckets,
  reminderSchedule,
  type AgingEntry,
} from "@/server/domain/invoice";
import { computeOrderTotals, ttcToHt } from "@/server/domain/order-totals";

type Tx = Prisma.TransactionClient;

const invoiceDetailsInclude = {
  lines: { orderBy: { sortOrder: "asc" as const } },
  payments: { orderBy: { paidAt: "asc" as const } },
  creditNotes: { select: { id: true, totalTtc: true, status: true } },
  company: {
    select: {
      id: true,
      legalName: true,
      paymentTermsDays: true,
    },
  },
} satisfies Prisma.InvoiceInclude;

function parseReminderOffsets(raw: unknown): number[] {
  if (!Array.isArray(raw)) {
    return [0, 7, 15];
  }
  const nums = raw.filter((v): v is number => typeof v === "number");
  return nums.length > 0 ? nums : [0, 7, 15];
}

async function loadSettings(tx: Tx) {
  return tx.settings.findUniqueOrThrow({ where: { id: "default" } });
}

export async function allocateInvoiceNumber(
  tx: Tx,
  prefix: string,
  year: number,
): Promise<string> {
  const seqId = `${prefix}-${year}`;
  await tx.$executeRaw`
    INSERT INTO "InvoiceSequence" ("id", "prefix", "year", "last")
    VALUES (${seqId}, ${prefix}, ${year}, 0)
    ON CONFLICT ("prefix", "year") DO NOTHING
  `;
  await tx.$executeRaw`
    SELECT "id" FROM "InvoiceSequence" WHERE "prefix" = ${prefix} AND "year" = ${year} FOR UPDATE
  `;
  const updated = await tx.invoiceSequence.update({
    where: { prefix_year: { prefix, year } },
    data: { last: { increment: 1 } },
  });
  return `${prefix}-${year}-${String(updated.last).padStart(4, "0")}`;
}

function lineFromTtc(input: {
  label: string;
  qty: number;
  unitPriceTtc: Money;
  vatRateBp: number;
  sortOrder?: number;
  orderId?: string;
}) {
  const lineTtc = input.qty * input.unitPriceTtc;
  const ht = ttcToHt(lineTtc, input.vatRateBp);
  return {
    label: input.label,
    qty: input.qty,
    unitPrice: input.unitPriceTtc,
    vatRateBp: input.vatRateBp,
    sortOrder: input.sortOrder ?? 0,
    orderId: input.orderId ?? null,
    lineTtc,
    ht,
    vat: lineTtc - ht,
  };
}

async function dueDateForCompany(
  tx: Tx,
  companyId: string,
  issueDate: Date,
  override?: Date,
): Promise<Date> {
  if (override) {
    return override;
  }
  const company = await tx.company.findUniqueOrThrow({
    where: { id: companyId },
  });
  const ms = company.paymentTermsDays * 86_400_000;
  return new Date(issueDate.getTime() + ms);
}

export async function scheduleRemindersForInvoice(
  tx: Tx,
  invoiceId: string,
  dueDate: Date,
  offsets?: number[],
): Promise<void> {
  const settings = await loadSettings(tx);
  const off = offsets ?? parseReminderOffsets(settings.invoiceReminderOffsets);
  const dates = reminderSchedule(dueDate, off);
  await tx.reminder.createMany({
    data: dates.map((scheduledFor) => ({
      invoiceId,
      scheduledFor,
      status: "SCHEDULED",
      channel: "WHATSAPP",
    })),
  });
}

export async function cancelReminders(
  tx: Tx,
  invoiceId: string,
): Promise<void> {
  await tx.reminder.updateMany({
    where: { invoiceId, status: "SCHEDULED" },
    data: { status: "CANCELLED" },
  });
}

async function syncInvoiceStatus(tx: Tx, invoiceId: string, now = new Date()) {
  const invoice = await tx.invoice.findUniqueOrThrow({
    where: { id: invoiceId },
    include: {
      payments: true,
      creditNotes: { select: { totalTtc: true } },
    },
  });
  const next = invoiceStatus(
    invoice,
    invoice.payments,
    invoice.creditNotes,
    now,
  );
  if (next !== invoice.status) {
    await tx.invoice.update({
      where: { id: invoiceId },
      data: { status: next },
    });
  }
  return next;
}

function nextReceiptNumber(
  invoiceNumber: string,
  paymentCount: number,
): string {
  return `${invoiceNumber}-R${String(paymentCount + 1).padStart(3, "0")}`;
}

export async function issueDepositInvoice(
  db: PrismaClient,
  input: {
    companyId: string;
    quoteId?: string;
    totalTtc: Money;
    pct: number;
    createdById: string;
    dueDate?: Date;
  },
) {
  assertMoney(input.totalTtc);
  const amount = depositAmount(input.totalTtc, input.pct);
  if (amount <= 0) {
    throw new Error("INVALID_DEPOSIT_AMOUNT");
  }

  return db.$transaction(async (tx) => {
    const company = await tx.company.findFirst({
      where: { id: input.companyId, deletedAt: null },
    });
    if (!company) {
      throw new Error("NOT_FOUND");
    }
    const settings = await loadSettings(tx);
    const issueDate = new Date();
    const dueDate = await dueDateForCompany(
      tx,
      input.companyId,
      issueDate,
      input.dueDate,
    );
    const vatRateBp = settings.vatRateBps;
    const number = await allocateInvoiceNumber(
      tx,
      settings.invoicePrefix,
      issueDate.getFullYear(),
    );
    const bucket = lineFromTtc({
      label: `Acompte ${input.pct} %`,
      qty: 1,
      unitPriceTtc: amount,
      vatRateBp,
    });

    const invoice = await tx.invoice.create({
      data: {
        number,
        companyId: input.companyId,
        type: "DEPOSIT",
        quoteId: input.quoteId ?? null,
        issueDate,
        dueDate,
        totalHt: bucket.ht,
        totalVat: bucket.vat,
        totalTtc: amount,
        vatBreakdown: [
          { vatRateBp, ht: bucket.ht, vat: bucket.vat, ttc: amount },
        ],
        status: "ISSUED",
        createdById: input.createdById,
        lines: {
          create: {
            label: bucket.label,
            qty: bucket.qty,
            unitPrice: bucket.unitPrice,
            vatRateBp: bucket.vatRateBp,
            sortOrder: 0,
          },
        },
      },
      include: invoiceDetailsInclude,
    });

    await scheduleRemindersForInvoice(tx, invoice.id, dueDate);
    return invoice;
  });
}

/**
 * Convertit un devis (lignes incluses) en facture FINAL liée au devis.
 * Refuse si le devis est refusé/expiré ou déjà facturé (FINAL/GROUPED non annulée).
 */
export async function convertQuoteToInvoice(
  db: PrismaClient,
  input: { quoteId: string; createdById: string },
) {
  return db.$transaction(async (tx) => {
    const quote = await tx.quote.findUnique({
      where: { id: input.quoteId },
      include: {
        lines: { orderBy: { sortOrder: "asc" } },
        company: true,
      },
    });
    if (!quote || quote.company.deletedAt) {
      throw new Error("NOT_FOUND");
    }
    if (quote.status === "REFUSED" || quote.status === "EXPIRED") {
      throw new Error("QUOTE_NOT_CONVERTIBLE");
    }
    if (quote.lines.length === 0) {
      throw new Error("BAD_REQUEST");
    }

    const already = await tx.invoice.findFirst({
      where: {
        quoteId: quote.id,
        type: { in: ["FINAL", "GROUPED"] },
        status: { not: "CANCELLED" },
      },
      select: { id: true },
    });
    if (already) {
      throw new Error("QUOTE_ALREADY_INVOICED");
    }

    const settings = await loadSettings(tx);
    const issueDate = new Date();
    const dueDate = await dueDateForCompany(tx, quote.companyId, issueDate);
    const number = await allocateInvoiceNumber(
      tx,
      settings.invoicePrefix,
      issueDate.getFullYear(),
    );

    const prepared = quote.lines.map((line, sortOrder) =>
      lineFromTtc({
        label: line.label,
        qty: line.qty,
        unitPriceTtc: line.unitPrice,
        vatRateBp: line.vatRateBp,
        sortOrder,
      }),
    );
    const totalHt = prepared.reduce((s, l) => s + l.ht, 0);
    const totalVat = prepared.reduce((s, l) => s + l.vat, 0);
    const totalTtc = prepared.reduce((s, l) => s + l.lineTtc, 0);
    assertMoney(totalTtc);

    const vatMap = new Map<
      number,
      { vatRateBp: number; ht: number; vat: number; ttc: number }
    >();
    for (const line of prepared) {
      const cur = vatMap.get(line.vatRateBp) ?? {
        vatRateBp: line.vatRateBp,
        ht: 0,
        vat: 0,
        ttc: 0,
      };
      cur.ht += line.ht;
      cur.vat += line.vat;
      cur.ttc += line.lineTtc;
      vatMap.set(line.vatRateBp, cur);
    }

    const invoice = await tx.invoice.create({
      data: {
        number,
        companyId: quote.companyId,
        type: "FINAL",
        quoteId: quote.id,
        issueDate,
        dueDate,
        totalHt,
        totalVat,
        totalTtc,
        vatBreakdown: [...vatMap.values()],
        status: "ISSUED",
        createdById: input.createdById,
        notes: quote.notes,
        lines: {
          create: prepared.map((l) => ({
            label: l.label,
            qty: l.qty,
            unitPrice: l.unitPrice,
            vatRateBp: l.vatRateBp,
            sortOrder: l.sortOrder,
          })),
        },
      },
      include: invoiceDetailsInclude,
    });

    if (quote.status !== "ACCEPTED") {
      await tx.quote.update({
        where: { id: quote.id },
        data: { status: "ACCEPTED", acceptedAt: new Date() },
      });
    }

    await scheduleRemindersForInvoice(tx, invoice.id, dueDate);
    return invoice;
  });
}

export async function issueFinalInvoice(
  db: PrismaClient,
  input: {
    companyId: string;
    quoteId?: string;
    totalTtc: Money;
    depositInvoiceIds: string[];
    createdById: string;
  },
) {
  assertMoney(input.totalTtc);

  return db.$transaction(async (tx) => {
    const company = await tx.company.findFirst({
      where: { id: input.companyId, deletedAt: null },
    });
    if (!company) {
      throw new Error("NOT_FOUND");
    }

    let depositsPaid = 0 as Money;
    for (const depId of input.depositInvoiceIds) {
      const dep = await tx.invoice.findFirst({
        where: {
          id: depId,
          companyId: input.companyId,
          type: "DEPOSIT",
        },
        include: { payments: true },
      });
      if (!dep) {
        throw new Error("DEPOSIT_NOT_FOUND");
      }
      for (const p of dep.payments) {
        depositsPaid = (depositsPaid + p.amount) as Money;
      }
    }

    const balanceTtc = finalInvoice(input.totalTtc, depositsPaid);
    if (balanceTtc <= 0) {
      throw new Error("NOTHING_TO_INVOICE");
    }

    const settings = await loadSettings(tx);
    const issueDate = new Date();
    const dueDate = await dueDateForCompany(tx, input.companyId, issueDate);
    const vatRateBp = settings.vatRateBps;
    const number = await allocateInvoiceNumber(
      tx,
      settings.invoicePrefix,
      issueDate.getFullYear(),
    );
    const bucket = lineFromTtc({
      label: "Facture de solde",
      qty: 1,
      unitPriceTtc: balanceTtc,
      vatRateBp,
    });

    const invoice = await tx.invoice.create({
      data: {
        number,
        companyId: input.companyId,
        type: "FINAL",
        quoteId: input.quoteId ?? null,
        relatedInvoiceIds: input.depositInvoiceIds,
        issueDate,
        dueDate,
        totalHt: bucket.ht,
        totalVat: bucket.vat,
        totalTtc: balanceTtc,
        vatBreakdown: [
          { vatRateBp, ht: bucket.ht, vat: bucket.vat, ttc: balanceTtc },
        ],
        status: "ISSUED",
        createdById: input.createdById,
        lines: {
          create: {
            label: bucket.label,
            qty: 1,
            unitPrice: balanceTtc,
            vatRateBp,
            sortOrder: 0,
          },
        },
      },
      include: invoiceDetailsInclude,
    });

    await scheduleRemindersForInvoice(tx, invoice.id, dueDate);
    return invoice;
  });
}

export async function issueGroupedInvoice(
  db: PrismaClient,
  input: {
    companyId: string;
    from: Date;
    to: Date;
    createdById: string;
  },
) {
  return db.$transaction(async (tx) => {
    const company = await tx.company.findFirst({
      where: { id: input.companyId, deletedAt: null },
    });
    if (!company) {
      throw new Error("NOT_FOUND");
    }

    const orderIds = await tx.$queryRaw<{ id: string }[]>`
      SELECT o."id"
      FROM "Order" o
      INNER JOIN "Ticket" t ON t."orderId" = o."id"
      WHERE o."companyId" = ${input.companyId}
        AND o."onCompanyAccount" = true
        AND o."status" = 'PAID'
        AND o."groupedInvoiceId" IS NULL
        AND t."createdAt" >= ${input.from}
        AND t."createdAt" <= ${input.to}
      FOR UPDATE OF o
    `;

    if (orderIds.length === 0) {
      throw new Error("NO_ORDERS_TO_INVOICE");
    }

    const orders = await tx.order.findMany({
      where: { id: { in: orderIds.map((r) => r.id) } },
      include: { ticket: true },
    });

    let totalTtc = 0;
    let totalHt = 0;
    let totalVat = 0;
    const lineCreates: Prisma.InvoiceLineCreateManyInput[] = [];
    let sortOrder = 0;

    for (const order of orders) {
      if (!order.ticket) {
        continue;
      }
      totalTtc += order.ticket.totalTtc;
      totalHt += order.ticket.totalHt;
      totalVat += order.ticket.totalVat;
      const vatRateBp =
        order.ticket.totalHt > 0
          ? Math.round((order.ticket.totalVat * 10_000) / order.ticket.totalHt)
          : 0;
      lineCreates.push({
        invoiceId: "",
        label: `Addition ${order.id.slice(0, 8)}`,
        qty: 1,
        unitPrice: order.ticket.totalTtc,
        vatRateBp,
        orderId: order.id,
        sortOrder: sortOrder++,
      });
    }

    if (totalTtc <= 0) {
      throw new Error("NO_ORDERS_TO_INVOICE");
    }

    const settings = await loadSettings(tx);
    const issueDate = new Date();
    const dueDate = await dueDateForCompany(tx, input.companyId, issueDate);
    const number = await allocateInvoiceNumber(
      tx,
      settings.invoicePrefix,
      issueDate.getFullYear(),
    );

    const invoice = await tx.invoice.create({
      data: {
        number,
        companyId: input.companyId,
        type: "GROUPED",
        issueDate,
        dueDate,
        totalHt,
        totalVat,
        totalTtc,
        vatBreakdown: orders
          .filter((o) => o.ticket)
          .map((o) => ({
            orderId: o.id,
            ttc: o.ticket?.totalTtc,
          })),
        status: "ISSUED",
        createdById: input.createdById,
      },
    });

    await tx.invoiceLine.createMany({
      data: lineCreates.map((l) => ({ ...l, invoiceId: invoice.id })),
    });

    await tx.order.updateMany({
      where: { id: { in: orders.map((o) => o.id) } },
      data: { groupedInvoiceId: invoice.id },
    });

    await scheduleRemindersForInvoice(tx, invoice.id, dueDate);

    const full = await tx.invoice.findUniqueOrThrow({
      where: { id: invoice.id },
      include: invoiceDetailsInclude,
    });
    return {
      ...full,
      balance: invoiceBalance(full, full.payments, full.creditNotes),
    };
  });
}

export async function issueCreditNote(
  db: PrismaClient,
  input: {
    invoiceId: string;
    reason: string;
    createdById: string;
  },
) {
  return db.$transaction(async (tx) => {
    const source = await tx.invoice.findUnique({
      where: { id: input.invoiceId },
      include: {
        payments: true,
        creditNotes: { select: { totalTtc: true } },
      },
    });
    if (!source || source.type === "CREDIT_NOTE") {
      throw new Error("NOT_FOUND");
    }

    const balance = invoiceBalance(source, source.payments, source.creditNotes);
    const amount = balance > 0 ? balance : source.totalTtc;
    assertMoney(amount);

    const settings = await loadSettings(tx);
    const issueDate = new Date();
    const dueDate = issueDate;
    const number = await allocateInvoiceNumber(
      tx,
      settings.invoicePrefix,
      issueDate.getFullYear(),
    );
    const vatRateBp = settings.vatRateBps;
    const totals = computeOrderTotals({
      lines: [
        {
          id: "cn",
          qty: 1,
          unitPriceTtc: amount,
          vatRateBp,
        },
      ],
    });

    const credit = await tx.invoice.create({
      data: {
        number,
        companyId: source.companyId,
        type: "CREDIT_NOTE",
        creditsInvoiceId: source.id,
        issueDate,
        dueDate,
        totalHt: totals.totalHt,
        totalVat: totals.totalVat,
        totalTtc: amount,
        vatBreakdown: totals.byVatRate,
        status: "PAID",
        notes: input.reason.trim(),
        createdById: input.createdById,
        lines: {
          create: {
            label: `Avoir sur ${source.number}`,
            qty: 1,
            unitPrice: amount,
            vatRateBp,
            sortOrder: 0,
          },
        },
      },
      include: invoiceDetailsInclude,
    });

    const newBalance = invoiceBalance(source, source.payments, [
      ...source.creditNotes,
      { totalTtc: amount },
    ]);
    if (newBalance === 0) {
      await cancelReminders(tx, source.id);
    }
    await syncInvoiceStatus(tx, source.id);

    return credit;
  });
}

export async function collectInvoicePayment(
  db: PrismaClient,
  input: {
    invoiceId: string;
    amount: Money;
    method: PaymentMethod;
    reference?: string;
    idempotencyKey: string;
    collectedById: string;
  },
) {
  assertMoney(input.amount);

  const existing = await db.invoicePayment.findUnique({
    where: { idempotencyKey: input.idempotencyKey },
    include: { invoice: true },
  });
  if (existing) {
    return existing;
  }

  return db.$transaction(
    async (tx) => {
      await tx.$executeRaw`
        SELECT "id" FROM "Invoice" WHERE "id" = ${input.invoiceId} FOR UPDATE
      `;

      const invoice = await tx.invoice.findUnique({
        where: { id: input.invoiceId },
        include: {
          payments: true,
          creditNotes: { select: { totalTtc: true } },
        },
      });
      if (!invoice || invoice.type === "CREDIT_NOTE") {
        throw new Error("NOT_FOUND");
      }

      if (
        !canAcceptPayment(
          invoice,
          invoice.payments,
          input.amount,
          invoice.creditNotes,
        )
      ) {
        if (
          input.amount >
          invoiceBalance(invoice, invoice.payments, invoice.creditNotes)
        ) {
          throw new Error("OVERPAYMENT");
        }
        throw new Error("PAYMENT_NOT_ALLOWED");
      }

      const receiptNumber = nextReceiptNumber(
        invoice.number,
        invoice.payments.length,
      );

      const payment = await tx.invoicePayment.create({
        data: {
          invoiceId: input.invoiceId,
          amount: input.amount,
          method: input.method,
          reference: input.reference ?? null,
          receiptNumber,
          idempotencyKey: input.idempotencyKey,
          collectedById: input.collectedById,
        },
      });

      const status = await syncInvoiceStatus(tx, input.invoiceId);
      if (status === "PAID") {
        await cancelReminders(tx, input.invoiceId);
      }

      return payment;
    },
    { isolationLevel: "Serializable" },
  );
}

export async function getInvoice(db: PrismaClient, invoiceId: string) {
  const invoice = await db.invoice.findUnique({
    where: { id: invoiceId },
    include: invoiceDetailsInclude,
  });
  if (!invoice) {
    throw new Error("NOT_FOUND");
  }
  const balance = invoiceBalance(
    invoice,
    invoice.payments,
    invoice.creditNotes,
  );
  return { ...invoice, balance };
}

export async function listInvoices(
  db: PrismaClient,
  input?: {
    companyId?: string;
    status?: InvoiceStatus;
    type?: InvoiceType;
    search?: string;
    openOnly?: boolean;
    take?: number;
    skip?: number;
  },
) {
  const search = input?.search?.trim();
  const rows = await db.invoice.findMany({
    where: {
      ...(input?.companyId ? { companyId: input.companyId } : {}),
      ...(input?.status ? { status: input.status } : {}),
      ...(input?.type ? { type: input.type } : {}),
      ...(search
        ? {
            OR: [
              { number: { contains: search, mode: "insensitive" } },
              {
                company: {
                  legalName: { contains: search, mode: "insensitive" },
                },
              },
            ],
          }
        : {}),
    },
    orderBy: { issueDate: "desc" },
    include: {
      payments: { select: { amount: true } },
      creditNotes: { select: { totalTtc: true } },
      company: { select: { id: true, legalName: true } },
    },
  });
  const mapped = rows.map((inv) => ({
    ...inv,
    balance: invoiceBalance(inv, inv.payments, inv.creditNotes),
  }));
  const filtered = input?.openOnly
    ? mapped.filter(
        (inv) =>
          inv.balance > 0 &&
          inv.status !== "CANCELLED" &&
          inv.type !== "CREDIT_NOTE",
      )
    : mapped;
  const take = Math.min(input?.take ?? 20, 100);
  const skip = input?.skip ?? 0;
  const outstanding = filtered.reduce(
    (sum, inv) =>
      inv.balance > 0 &&
      inv.status !== "CANCELLED" &&
      inv.type !== "CREDIT_NOTE"
        ? sum + inv.balance
        : sum,
    0,
  );
  return {
    total: filtered.length,
    outstanding,
    items: filtered.slice(skip, skip + take),
  };
}

export type AgingReport = {
  entries: Array<
    AgingEntry & {
      invoiceNumber: string;
      companyName: string;
    }
  >;
  totalsByBucket: Record<AgingEntry["bucket"], number>;
};

export async function getAgingReport(
  db: PrismaClient,
  now = new Date(),
): Promise<AgingReport> {
  const invoices = await db.invoice.findMany({
    where: {
      type: { in: ["DEPOSIT", "FINAL", "GROUPED"] },
      status: { in: ["ISSUED", "PARTIALLY_PAID", "OVERDUE"] },
    },
    include: {
      payments: { select: { amount: true } },
      creditNotes: { select: { totalTtc: true } },
      company: { select: { legalName: true } },
    },
  });
  const buckets = agingBuckets(
    invoices.map((inv) => ({
      id: inv.id,
      companyId: inv.companyId,
      totalTtc: inv.totalTtc,
      dueDate: inv.dueDate,
      status: inv.status,
      payments: inv.payments,
      creditNotes: inv.creditNotes,
    })),
    now,
  );
  const byId = new Map(invoices.map((inv) => [inv.id, inv]));
  const totalsByBucket: AgingReport["totalsByBucket"] = {
    current: 0,
    "0-30": 0,
    "31-60": 0,
    ">60": 0,
  };
  const entries = buckets.map((e) => {
    totalsByBucket[e.bucket] += e.balance;
    const inv = byId.get(e.invoiceId);
    return {
      ...e,
      invoiceNumber: inv?.number ?? e.invoiceId,
      companyName: inv?.company.legalName ?? "",
    };
  });
  return { entries, totalsByBucket };
}

export function agingReportToCsv(report: AgingReport): string {
  const header = "facture;entreprise;echeance;tranche;solde\n";
  const lines = report.entries.map(
    (e) =>
      `${e.invoiceNumber};${e.companyName};${e.dueDate.toISOString().slice(0, 10)};${e.bucket};${e.balance}`,
  );
  return header + lines.join("\n");
}

/** Escape for CSV cells. */
export function agingToCsv(
  rows: Array<{
    invoiceId: string;
    companyId: string;
    companyName?: string;
    balance: number;
    dueDate: Date;
    bucket: string;
  }>,
): string {
  const header = "invoiceId,companyId,companyName,balance,dueDate,bucket";
  const lines = rows.map((r) => {
    const name = (r.companyName ?? "").replace(/"/g, '""');
    return [
      r.invoiceId,
      r.companyId,
      `"${name}"`,
      r.balance,
      r.dueDate.toISOString().slice(0, 10),
      r.bucket,
    ].join(",");
  });
  return [header, ...lines].join("\n");
}

/** Mark open invoices as OVERDUE when past due date (worker job). */
export async function markOverdueInvoices(
  db: PrismaClient,
  now = new Date(),
): Promise<number> {
  const invoices = await db.invoice.findMany({
    where: {
      type: { in: ["DEPOSIT", "FINAL", "GROUPED"] },
      status: { in: ["ISSUED", "PARTIALLY_PAID", "OVERDUE"] },
    },
    include: {
      payments: true,
      creditNotes: { select: { totalTtc: true } },
    },
  });

  let updated = 0;
  for (const inv of invoices) {
    const next = invoiceStatus(inv, inv.payments, inv.creditNotes, now);
    if (next !== inv.status) {
      await db.invoice.update({
        where: { id: inv.id },
        data: { status: next },
      });
      updated += 1;
    }
  }
  return updated;
}
