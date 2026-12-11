import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getEnv, resetEnvCache } from "@/lib/env";
import { invoiceBalance } from "@/server/domain/invoice";
import {
  allocateInvoiceNumber,
  collectInvoicePayment,
  convertQuoteToInvoice,
  issueCreditNote,
  issueDepositInvoice,
  issueFinalInvoice,
} from "@/server/services/invoices";
import { getTestDatabase, type TestDatabase } from "../helpers/db";
import { validEnvFixture } from "../helpers/env";

async function resetInvoiceTables(db: TestDatabase["prisma"]): Promise<void> {
  await db.$executeRawUnsafe(
    `ALTER TABLE "Invoice" DISABLE TRIGGER invoice_no_delete`,
  );
  try {
    await db.reminder.deleteMany();
    await db.invoicePayment.deleteMany();
    await db.invoiceLine.deleteMany();
    await db.invoice.deleteMany();
    await db.invoiceSequence.deleteMany();
    await db.quoteLine.deleteMany();
    await db.reservation.deleteMany();
    await db.quote.deleteMany();
    await db.companyContact.deleteMany();
    await db.company.deleteMany();
  } finally {
    await db.$executeRawUnsafe(
      `ALTER TABLE "Invoice" ENABLE TRIGGER invoice_no_delete`,
    );
  }
}

describe("cycle facturation entreprise", () => {
  let db: TestDatabase;
  let managerId: string;
  let companyId: string;

  beforeAll(async () => {
    for (const [k, v] of Object.entries(validEnvFixture())) {
      process.env[k] = v;
    }
    resetEnvCache();
    getEnv();
    db = await getTestDatabase();
  }, 180_000);

  afterAll(async () => {
    await db?.stop();
  });

  beforeEach(async () => {
    await resetInvoiceTables(db.prisma);
    await db.prisma.user.deleteMany();
    const manager = await db.prisma.user.create({
      data: {
        phone: "+237600000099",
        firstName: "Manager",
        lastName: "Test",
        role: "MANAGER",
      },
    });
    managerId = manager.id;
    const company = await db.prisma.company.create({
      data: {
        legalName: "SARL Test",
        paymentTermsDays: 30,
      },
    });
    companyId = company.id;
  });

  it("acompte 30 % → deux paiements partiels → solde → payé", async () => {
    const totalTtc = 100_000;
    const deposit = await issueDepositInvoice(db.prisma, {
      companyId,
      totalTtc,
      pct: 30,
      createdById: managerId,
    });
    expect(deposit.totalTtc).toBe(30_000);

    await collectInvoicePayment(db.prisma, {
      invoiceId: deposit.id,
      amount: 10_000,
      method: "CASH",
      idempotencyKey: randomUUID(),
      collectedById: managerId,
    });
    await collectInvoicePayment(db.prisma, {
      invoiceId: deposit.id,
      amount: 20_000,
      method: "ORANGE_MONEY",
      reference: "OM-1",
      idempotencyKey: randomUUID(),
      collectedById: managerId,
    });

    const paidDeposit = await db.prisma.invoice.findUniqueOrThrow({
      where: { id: deposit.id },
      include: { payments: true, creditNotes: true },
    });
    expect(paidDeposit.status).toBe("PAID");

    const finalInv = await issueFinalInvoice(db.prisma, {
      companyId,
      totalTtc,
      depositInvoiceIds: [deposit.id],
      createdById: managerId,
    });
    expect(finalInv.totalTtc).toBe(70_000);

    await collectInvoicePayment(db.prisma, {
      invoiceId: finalInv.id,
      amount: 70_000,
      method: "CARD",
      reference: "VIR-1",
      idempotencyKey: randomUUID(),
      collectedById: managerId,
    });

    const done = await db.prisma.invoice.findUniqueOrThrow({
      where: { id: finalInv.id },
    });
    expect(done.status).toBe("PAID");
  });

  it("refuse un trop-perçu", async () => {
    const inv = await issueDepositInvoice(db.prisma, {
      companyId,
      totalTtc: 50_000,
      pct: 100,
      createdById: managerId,
    });

    await expect(
      collectInvoicePayment(db.prisma, {
        invoiceId: inv.id,
        amount: inv.totalTtc + 1,
        method: "CASH",
        idempotencyKey: randomUUID(),
        collectedById: managerId,
      }),
    ).rejects.toThrow("OVERPAYMENT");
  });

  it("émet un avoir qui solde la facture source", async () => {
    const inv = await issueDepositInvoice(db.prisma, {
      companyId,
      totalTtc: 40_000,
      pct: 100,
      createdById: managerId,
    });
    await collectInvoicePayment(db.prisma, {
      invoiceId: inv.id,
      amount: 20_000,
      method: "CASH",
      idempotencyKey: randomUUID(),
      collectedById: managerId,
    });

    await issueCreditNote(db.prisma, {
      invoiceId: inv.id,
      reason: "Annulation partielle",
      createdById: managerId,
    });

    const source = await db.prisma.invoice.findUniqueOrThrow({
      where: { id: inv.id },
      include: { payments: true, creditNotes: true },
    });
    expect(invoiceBalance(source, source.payments, source.creditNotes)).toBe(0);
    expect(source.status).toBe("PAID");

    const cancelledReminders = await db.prisma.reminder.count({
      where: { invoiceId: inv.id, status: "CANCELLED" },
    });
    expect(cancelledReminders).toBeGreaterThan(0);
  });

  it("alloue des numéros de facture distincts en concurrence", async () => {
    const year = new Date().getFullYear();
    const numbers = await Promise.all([
      db.prisma.$transaction((tx) => allocateInvoiceNumber(tx, "TST", year)),
      db.prisma.$transaction((tx) => allocateInvoiceNumber(tx, "TST", year)),
    ]);
    expect(numbers[0]).not.toBe(numbers[1]);
    expect(new Set(numbers).size).toBe(2);
  });

  it("convertit un devis en facture FINAL avec les lignes", async () => {
    const quote = await db.prisma.quote.create({
      data: {
        companyId,
        status: "SENT",
        validUntil: new Date(Date.now() + 7 * 86_400_000),
        totalHt: 84_143,
        totalVat: 15_857,
        totalTtc: 100_000,
        vatRateBps: 1925,
        createdById: managerId,
        lines: {
          create: [
            {
              label: "Buffet entreprise",
              qty: 10,
              unitPrice: 8_000,
              vatRateBp: 1925,
              sortOrder: 0,
            },
            {
              label: "Boissons",
              qty: 1,
              unitPrice: 20_000,
              vatRateBp: 1925,
              sortOrder: 1,
            },
          ],
        },
      },
    });

    const invoice = await convertQuoteToInvoice(db.prisma, {
      quoteId: quote.id,
      createdById: managerId,
    });

    expect(invoice.type).toBe("FINAL");
    expect(invoice.quoteId).toBe(quote.id);
    expect(invoice.totalTtc).toBe(100_000);
    expect(invoice.lines).toHaveLength(2);

    const updatedQuote = await db.prisma.quote.findUniqueOrThrow({
      where: { id: quote.id },
    });
    expect(updatedQuote.status).toBe("ACCEPTED");

    await expect(
      convertQuoteToInvoice(db.prisma, {
        quoteId: quote.id,
        createdById: managerId,
      }),
    ).rejects.toThrow("QUOTE_ALREADY_INVOICED");
  });
});
