import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { resetEnvCache } from "@/lib/env";
import {
  createCategory,
  createProduct,
  createProductOption,
  listProducts,
  softDeleteProduct,
  updateProduct,
} from "@/server/services/catalog";
import {
  getTestDatabase,
  resetPosTables,
  type TestDatabase,
} from "../helpers/db";
import { validEnvFixture } from "../helpers/env";

describe("catalogue produits", () => {
  let db: TestDatabase;
  let _categoryId: string;
  let otherCategoryId: string;
  let productId: string;

  beforeAll(async () => {
    for (const [k, v] of Object.entries(validEnvFixture())) {
      process.env[k] = v;
    }
    resetEnvCache();
    db = await getTestDatabase();
  }, 180_000);

  afterAll(async () => {
    if (db) await db.stop();
  });

  beforeEach(async () => {
    const p = db.prisma;
    await resetPosTables(p);
    const cat = await createCategory(p, { name: "Boissons" });
    const other = await createCategory(p, { name: "Buffets" });
    _categoryId = cat.id;
    otherCategoryId = other.id;
    const product = await createProduct(p, {
      categoryId: cat.id,
      name: "Jus ananas",
      priceTtc: 1500,
    });
    productId = product.id;
  });

  it("modifie nom, prix et catégorie d’un produit", async () => {
    const result = await updateProduct(db.prisma, {
      id: productId,
      name: "Jus mangue",
      priceTtc: 2000,
      categoryId: otherCategoryId,
    });
    expect(result.product.name).toBe("Jus mangue");
    expect(result.product.priceTtc).toBe(2000);
    expect(result.product.categoryId).toBe(otherCategoryId);
    expect(result.priceChange).toEqual({ before: 1500, after: 2000 });

    const listed = await listProducts(db.prisma);
    expect(listed).toHaveLength(1);
    expect(listed[0]?.name).toBe("Jus mangue");
  });

  it("refuse la modification d’un produit inconnu", async () => {
    await expect(
      updateProduct(db.prisma, { id: "missing", name: "X" }),
    ).rejects.toThrow("NOT_FOUND");
  });

  it("supprime logiquement un produit et ses options", async () => {
    await createProductOption(db.prisma, {
      productId,
      name: "Sans glace",
      priceDeltaTtc: 0,
    });

    await softDeleteProduct(db.prisma, { id: productId });

    const listed = await listProducts(db.prisma);
    expect(listed).toHaveLength(0);

    const row = await db.prisma.product.findUnique({
      where: { id: productId },
    });
    expect(row?.deletedAt).not.toBeNull();
    expect(row?.isAvailable).toBe(false);

    const options = await db.prisma.productOption.findMany({
      where: { productId },
    });
    expect(options).toHaveLength(1);
    expect(options[0]?.deletedAt).not.toBeNull();
  });

  it("refuse une seconde suppression du même produit", async () => {
    await softDeleteProduct(db.prisma, { id: productId });
    await expect(
      softDeleteProduct(db.prisma, { id: productId }),
    ).rejects.toThrow("NOT_FOUND");
  });
});
