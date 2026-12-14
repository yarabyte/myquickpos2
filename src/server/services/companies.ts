import type { Prisma, PrismaClient } from "@prisma/client";
import type { Money } from "@/lib/money";
import { assertMoney } from "@/lib/money";
import { normalizePhone } from "@/lib/phone";
import { invoiceBalance } from "@/server/domain/invoice";

type Db = PrismaClient | Prisma.TransactionClient;

const companyInclude = {
  contacts: { orderBy: { isPrimary: "desc" as const } },
} satisfies Prisma.CompanyInclude;

type InvoiceWithPayments = {
  totalTtc: number;
  status: string;
  payments: { amount: number }[];
  creditNotes: { totalTtc: number }[];
};

function sumOutstanding(invoices: InvoiceWithPayments[]): Money {
  let total = 0;
  for (const inv of invoices) {
    if (inv.status === "CANCELLED" || inv.status === "PAID") {
      continue;
    }
    const balance = invoiceBalance(inv, inv.payments, inv.creditNotes);
    total += balance;
  }
  return total as Money;
}

const openInvoiceInclude = {
  payments: { select: { amount: true } },
  creditNotes: { select: { totalTtc: true } },
} satisfies Prisma.InvoiceInclude;

export async function listCompanies(
  db: PrismaClient,
  input?: { query?: string; take?: number; skip?: number },
) {
  const q = input?.query?.trim();
  const where: Prisma.CompanyWhereInput = {
    deletedAt: null,
    ...(q
      ? {
          OR: [
            { legalName: { contains: q, mode: "insensitive" } },
            { niu: { contains: q, mode: "insensitive" } },
          ],
        }
      : {}),
  };
  const take =
    input?.take !== undefined
      ? Math.min(Math.max(input.take, 1), 100)
      : undefined;
  const skip = input?.skip ?? 0;
  const [rows, total] = await Promise.all([
    db.company.findMany({
      where,
      orderBy: { legalName: "asc" },
      include: { contacts: { orderBy: { isPrimary: "desc" }, take: 1 } },
      ...(take !== undefined ? { take, skip } : {}),
    }),
    db.company.count({ where }),
  ]);
  return {
    total,
    items: rows.map((c) => {
      const primary = c.contacts[0];
      return {
        id: c.id,
        legalName: c.legalName,
        niu: c.niu,
        address: c.address,
        paymentTermsDays: c.paymentTermsDays,
        creditLimit: c.creditLimit,
        createdAt: c.createdAt,
        updatedAt: c.updatedAt,
        primaryContact: primary
          ? { name: primary.name, phone: primary.phone }
          : null,
      };
    }),
  };
}

export async function checkCompanyCredit(
  db: PrismaClient,
  input: { companyId: string; additionalAmount: Money },
) {
  const exceeded = await wouldExceedCreditLimit(
    db,
    input.companyId,
    input.additionalAmount,
  );
  return { creditLimitExceeded: exceeded };
}

export async function getCompany(db: PrismaClient, id: string) {
  const company = await db.company.findFirst({
    where: { id, deletedAt: null },
    include: {
      ...companyInclude,
      quotes: {
        orderBy: { createdAt: "desc" },
        take: 20,
        include: {
          lines: { orderBy: { sortOrder: "asc" } },
        },
      },
      invoices: {
        where: { type: { in: ["DEPOSIT", "FINAL", "GROUPED"] } },
        orderBy: { createdAt: "desc" },
        take: 20,
      },
    },
  });
  if (!company) {
    throw new Error("NOT_FOUND");
  }
  const openInvoices = await db.invoice.findMany({
    where: {
      companyId: id,
      type: { in: ["DEPOSIT", "FINAL", "GROUPED"] },
      status: { notIn: ["CANCELLED", "PAID"] },
    },
    include: openInvoiceInclude,
  });
  const outstanding = sumOutstanding(openInvoices);
  return { ...company, outstanding };
}

export async function createCompany(
  db: PrismaClient,
  input: {
    legalName: string;
    niu?: string;
    address?: string;
    paymentTermsDays?: number;
    creditLimit?: number | null;
  },
) {
  if (!input.legalName.trim()) {
    throw new Error("BAD_REQUEST");
  }
  if (input.creditLimit != null) {
    assertMoney(input.creditLimit);
  }
  return db.company.create({
    data: {
      legalName: input.legalName.trim(),
      niu: input.niu?.trim() || null,
      address: input.address?.trim() || null,
      paymentTermsDays: input.paymentTermsDays ?? 30,
      creditLimit: input.creditLimit ?? null,
    },
    include: companyInclude,
  });
}

export async function updateCompany(
  db: PrismaClient,
  id: string,
  input: {
    legalName?: string;
    niu?: string | null;
    address?: string | null;
    paymentTermsDays?: number;
    creditLimit?: number | null;
  },
) {
  const existing = await db.company.findFirst({
    where: { id, deletedAt: null },
  });
  if (!existing) {
    throw new Error("NOT_FOUND");
  }
  if (input.creditLimit != null) {
    assertMoney(input.creditLimit);
  }
  return db.company.update({
    where: { id },
    data: {
      ...(input.legalName !== undefined
        ? { legalName: input.legalName.trim() }
        : {}),
      ...(input.niu !== undefined ? { niu: input.niu } : {}),
      ...(input.address !== undefined ? { address: input.address } : {}),
      ...(input.paymentTermsDays !== undefined
        ? { paymentTermsDays: input.paymentTermsDays }
        : {}),
      ...(input.creditLimit !== undefined
        ? { creditLimit: input.creditLimit }
        : {}),
    },
    include: companyInclude,
  });
}

export async function softDeleteCompany(db: PrismaClient, id: string) {
  const existing = await db.company.findFirst({
    where: { id, deletedAt: null },
  });
  if (!existing) {
    throw new Error("NOT_FOUND");
  }
  await db.company.update({
    where: { id },
    data: { deletedAt: new Date() },
  });
}

export async function addContact(
  db: PrismaClient,
  input: {
    companyId: string;
    name: string;
    phone: string;
    email?: string;
    isPrimary?: boolean;
  },
) {
  const company = await db.company.findFirst({
    where: { id: input.companyId, deletedAt: null },
  });
  if (!company) {
    throw new Error("NOT_FOUND");
  }
  const phone = normalizePhone(input.phone);
  if (!phone) {
    throw new Error("INVALID_PHONE");
  }
  return db.$transaction(async (tx) => {
    if (input.isPrimary) {
      await tx.companyContact.updateMany({
        where: { companyId: input.companyId },
        data: { isPrimary: false },
      });
    }
    return tx.companyContact.create({
      data: {
        companyId: input.companyId,
        name: input.name.trim(),
        phone,
        email: input.email?.trim() || null,
        isPrimary: input.isPrimary ?? false,
      },
    });
  });
}

export async function updateContact(
  db: PrismaClient,
  input: {
    contactId: string;
    name?: string;
    phone?: string;
    email?: string | null;
    isPrimary?: boolean;
  },
) {
  const contact = await db.companyContact.findUnique({
    where: { id: input.contactId },
    include: { company: true },
  });
  if (!contact || contact.company.deletedAt) {
    throw new Error("NOT_FOUND");
  }
  let phone = contact.phone;
  if (input.phone !== undefined) {
    const normalized = normalizePhone(input.phone);
    if (!normalized) {
      throw new Error("INVALID_PHONE");
    }
    phone = normalized;
  }
  return db.$transaction(async (tx) => {
    if (input.isPrimary) {
      await tx.companyContact.updateMany({
        where: { companyId: contact.companyId },
        data: { isPrimary: false },
      });
    }
    return tx.companyContact.update({
      where: { id: input.contactId },
      data: {
        ...(input.name !== undefined ? { name: input.name.trim() } : {}),
        ...(input.phone !== undefined ? { phone } : {}),
        ...(input.email !== undefined ? { email: input.email } : {}),
        ...(input.isPrimary !== undefined
          ? { isPrimary: input.isPrimary }
          : {}),
      },
    });
  });
}

export async function removeContact(db: PrismaClient, contactId: string) {
  const contact = await db.companyContact.findUnique({
    where: { id: contactId },
    include: { company: true },
  });
  if (!contact || contact.company.deletedAt) {
    throw new Error("NOT_FOUND");
  }
  await db.companyContact.delete({ where: { id: contactId } });
}

export async function getCompanyOutstanding(
  db: Db,
  companyId: string,
): Promise<Money> {
  const company = await db.company.findFirst({
    where: { id: companyId, deletedAt: null },
  });
  if (!company) {
    throw new Error("NOT_FOUND");
  }
  const invoices = await db.invoice.findMany({
    where: {
      companyId,
      type: { in: ["DEPOSIT", "FINAL", "GROUPED"] },
      status: { notIn: ["CANCELLED", "PAID"] },
    },
    include: openInvoiceInclude,
  });
  return sumOutstanding(invoices);
}

export async function wouldExceedCreditLimit(
  db: Db,
  companyId: string,
  additionalAmount: Money,
): Promise<boolean> {
  assertMoney(additionalAmount);
  const company = await db.company.findFirst({
    where: { id: companyId, deletedAt: null },
  });
  if (!company) {
    throw new Error("NOT_FOUND");
  }
  if (company.creditLimit == null) {
    return false;
  }
  const outstanding = await getCompanyOutstanding(db, companyId);
  return outstanding + additionalAmount > company.creditLimit;
}

export async function attachCompanyToOrder(
  db: PrismaClient,
  input: { orderId: string; companyId: string; expectedVersion: number },
) {
  const company = await db.company.findFirst({
    where: { id: input.companyId, deletedAt: null },
  });
  if (!company) {
    throw new Error("NOT_FOUND");
  }
  return db.$transaction(async (tx) => {
    const order = await tx.order.findUnique({ where: { id: input.orderId } });
    if (!order) {
      throw new Error("ORDER_NOT_FOUND");
    }
    if (order.version !== input.expectedVersion) {
      throw new Error("VERSION_CONFLICT");
    }
    if (order.status === "PAID" || order.status === "VOID") {
      throw new Error("ORDER_CLOSED");
    }
    return tx.order.update({
      where: { id: input.orderId },
      data: {
        companyId: input.companyId,
        version: { increment: 1 },
      },
    });
  });
}
