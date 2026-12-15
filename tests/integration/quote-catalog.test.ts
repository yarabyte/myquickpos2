import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getEnv, resetEnvCache } from "@/lib/env";
import { createCategory, createProduct } from "@/server/services/catalog";
import { createQuote, updateQuoteDraft } from "@/server/services/quotes";
import { getTestDatabase, type TestDatabase } from "../helpers/db";
import { validEnvFixture } from "../helpers/env";

async function resetQuoteTables(db: TestDatabase["prisma"]): Promise<void> {
  await db.$executeRawUnsafe(
    `ALTER TABLE "Invoice" DISABLE TRIGGER invoice_no_delete`,
  );
  try {
    await db.reminder.deleteMany();
    await db.invoicePayment.deleteMany();
    await db.invoiceLine.deleteMany();
    await db.invoice.deleteMany();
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
  await db.productOption.deleteMany();
  await db.product.deleteMany();
  await db.category.deleteMany();
  await db.user.deleteMany();
}

describe("devis avec lignes catalogue", () => {
  let db: TestDatabase;
  let adminId: string;
  let companyId: string;
  let productId: string;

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
    await resetQuoteTables(db.prisma);
    const admin = await db.prisma.user.create({
      data: {
        phone: "+237600000088",
        firstName: "Admin",
        lastName: "Quote",
        role: "ADMIN",
      },
    });
    adminId = admin.id;
    const company = await db.prisma.company.create({
      data: {
        legalName: "Entreprise Catalogue SA",
        paymentTermsDays: 15,
      },
    });
    companyId = company.id;
    const category = await createCategory(db.prisma, { name: "Buffets" });
    const product = await createProduct(db.prisma, {
      categoryId: category.id,
      name: "Buffet midi",
      priceTtc: 5000,
      vatRateBp: 1925,
    });
    productId = product.id;
  });

  it("persiste productId sur une ligne de devis créée depuis le catalogue", async () => {
    const quote = await createQuote(db.prisma, {
      companyId,
      validUntil: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      createdById: adminId,
      lines: [
        {
          label: "Buffet midi",
          productId,
          qty: 3,
          unitPrice: 5000,
          vatRateBp: 1925,
        },
      ],
    });

    expect(quote.lines).toHaveLength(1);
    expect(quote.lines[0]?.productId).toBe(productId);
    expect(quote.lines[0]?.label).toBe("Buffet midi");
    expect(quote.totalTtc).toBe(15_000);
  });

  it("conserve productId lors d’une mise à jour de brouillon", async () => {
    const quote = await createQuote(db.prisma, {
      companyId,
      validUntil: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      createdById: adminId,
      lines: [
        {
          label: "Buffet midi",
          productId,
          qty: 1,
          unitPrice: 5000,
          vatRateBp: 1925,
        },
      ],
    });

    const updated = await updateQuoteDraft(db.prisma, {
      quoteId: quote.id,
      lines: [
        {
          label: "Buffet midi",
          productId,
          qty: 4,
          unitPrice: 5000,
          vatRateBp: 1925,
        },
        {
          label: "Location salle",
          qty: 1,
          unitPrice: 20_000,
          vatRateBp: 0,
        },
      ],
    });

    expect(updated.lines).toHaveLength(2);
    expect(updated.lines.find((l) => l.productId === productId)?.qty).toBe(4);
    expect(
      updated.lines.find((l) => l.label === "Location salle")?.productId,
    ).toBeNull();
  });
});
