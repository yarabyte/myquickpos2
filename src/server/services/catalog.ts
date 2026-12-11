import type {
  Prisma,
  PrismaClient,
  ProductKind,
  ProductOutlet,
} from "@prisma/client";

const categorySelect = {
  id: true,
  name: true,
  sortOrder: true,
  createdAt: true,
  updatedAt: true,
} as const;

const productSelect = {
  id: true,
  categoryId: true,
  name: true,
  priceTtc: true,
  vatRateBp: true,
  kind: true,
  outlet: true,
  isAvailable: true,
  sortOrder: true,
  createdAt: true,
  updatedAt: true,
} as const;

const optionSelect = {
  id: true,
  productId: true,
  name: true,
  priceDeltaTtc: true,
  sortOrder: true,
  createdAt: true,
  updatedAt: true,
} as const;

export async function listCategories(db: PrismaClient) {
  return db.category.findMany({
    where: { deletedAt: null },
    orderBy: { sortOrder: "asc" },
    select: categorySelect,
  });
}

export async function createCategory(
  db: PrismaClient,
  input: { name: string },
) {
  const maxSort = await db.category.aggregate({
    where: { deletedAt: null },
    _max: { sortOrder: true },
  });
  return db.category.create({
    data: {
      name: input.name,
      sortOrder: (maxSort._max.sortOrder ?? -1) + 1,
    },
    select: categorySelect,
  });
}

export async function updateCategory(
  db: PrismaClient,
  input: { id: string; name: string },
) {
  const existing = await db.category.findFirst({
    where: { id: input.id, deletedAt: null },
  });
  if (!existing) {
    throw new Error("NOT_FOUND");
  }
  return db.category.update({
    where: { id: input.id },
    data: { name: input.name },
    select: categorySelect,
  });
}

export async function reorderCategories(
  db: PrismaClient,
  input: { orderedIds: string[] },
) {
  await db.$transaction(
    input.orderedIds.map((id, sortOrder) =>
      db.category.updateMany({
        where: { id, deletedAt: null },
        data: { sortOrder },
      }),
    ),
  );
  return listCategories(db);
}

export async function softDeleteCategory(
  db: PrismaClient,
  input: { id: string },
) {
  const existing = await db.category.findFirst({
    where: { id: input.id, deletedAt: null },
  });
  if (!existing) {
    throw new Error("NOT_FOUND");
  }
  await db.category.update({
    where: { id: input.id },
    data: { deletedAt: new Date() },
  });
}

export async function listProducts(
  db: PrismaClient,
  input?: { categoryId?: string },
) {
  return db.product.findMany({
    where: {
      deletedAt: null,
      ...(input?.categoryId ? { categoryId: input.categoryId } : {}),
    },
    orderBy: [{ categoryId: "asc" }, { sortOrder: "asc" }],
    select: {
      ...productSelect,
      options: {
        where: { deletedAt: null },
        orderBy: { sortOrder: "asc" },
        select: optionSelect,
      },
    },
  });
}

export async function createProduct(
  db: PrismaClient,
  input: {
    categoryId: string;
    name: string;
    priceTtc: number;
    vatRateBp?: number;
    kind?: ProductKind;
    outlet?: ProductOutlet;
  },
) {
  const category = await db.category.findFirst({
    where: { id: input.categoryId, deletedAt: null },
  });
  if (!category) {
    throw new Error("CATEGORY_NOT_FOUND");
  }
  const maxSort = await db.product.aggregate({
    where: { categoryId: input.categoryId, deletedAt: null },
    _max: { sortOrder: true },
  });
  return db.product.create({
    data: {
      categoryId: input.categoryId,
      name: input.name,
      priceTtc: input.priceTtc,
      vatRateBp: input.vatRateBp ?? 1925,
      kind: input.kind ?? "STANDARD",
      outlet: input.outlet ?? "BOTH",
      sortOrder: (maxSort._max.sortOrder ?? -1) + 1,
    },
    select: productSelect,
  });
}

export type UpdateProductResult = {
  product: Prisma.ProductGetPayload<{ select: typeof productSelect }>;
  priceChange?: { before: number; after: number };
};

export async function updateProduct(
  db: PrismaClient,
  input: {
    id: string;
    name?: string;
    priceTtc?: number;
    vatRateBp?: number;
    kind?: ProductKind;
    outlet?: ProductOutlet;
    categoryId?: string;
  },
): Promise<UpdateProductResult> {
  const existing = await db.product.findFirst({
    where: { id: input.id, deletedAt: null },
  });
  if (!existing) {
    throw new Error("NOT_FOUND");
  }
  if (input.categoryId) {
    const category = await db.category.findFirst({
      where: { id: input.categoryId, deletedAt: null },
    });
    if (!category) {
      throw new Error("CATEGORY_NOT_FOUND");
    }
  }
  const data: Prisma.ProductUpdateInput = {};
  if (input.name !== undefined) data.name = input.name;
  if (input.priceTtc !== undefined) data.priceTtc = input.priceTtc;
  if (input.vatRateBp !== undefined) data.vatRateBp = input.vatRateBp;
  if (input.kind !== undefined) data.kind = input.kind;
  if (input.outlet !== undefined) data.outlet = input.outlet;
  if (input.categoryId !== undefined) {
    data.category = { connect: { id: input.categoryId } };
  }

  const product = await db.product.update({
    where: { id: input.id },
    data,
    select: productSelect,
  });

  const result: UpdateProductResult = { product };
  if (input.priceTtc !== undefined && input.priceTtc !== existing.priceTtc) {
    result.priceChange = {
      before: existing.priceTtc,
      after: input.priceTtc,
    };
  }
  return result;
}

export async function toggleAvailability(
  db: PrismaClient,
  input: { id: string; isAvailable: boolean },
) {
  const existing = await db.product.findFirst({
    where: { id: input.id, deletedAt: null },
  });
  if (!existing) {
    throw new Error("NOT_FOUND");
  }
  return db.product.update({
    where: { id: input.id },
    data: { isAvailable: input.isAvailable },
    select: productSelect,
  });
}

export async function softDeleteProduct(
  db: PrismaClient,
  input: { id: string },
) {
  const existing = await db.product.findFirst({
    where: { id: input.id, deletedAt: null },
  });
  if (!existing) {
    throw new Error("NOT_FOUND");
  }
  const deletedAt = new Date();
  await db.$transaction([
    db.product.update({
      where: { id: input.id },
      data: { deletedAt, isAvailable: false },
    }),
    db.productOption.updateMany({
      where: { productId: input.id, deletedAt: null },
      data: { deletedAt },
    }),
  ]);
}

export async function reorderProducts(
  db: PrismaClient,
  input: { categoryId: string; orderedIds: string[] },
) {
  await db.$transaction(
    input.orderedIds.map((id, sortOrder) =>
      db.product.updateMany({
        where: {
          id,
          categoryId: input.categoryId,
          deletedAt: null,
        },
        data: { sortOrder },
      }),
    ),
  );
  return listProducts(db, { categoryId: input.categoryId });
}

export async function createProductOption(
  db: PrismaClient,
  input: {
    productId: string;
    name: string;
    priceDeltaTtc?: number;
  },
) {
  const product = await db.product.findFirst({
    where: { id: input.productId, deletedAt: null },
  });
  if (!product) {
    throw new Error("NOT_FOUND");
  }
  const maxSort = await db.productOption.aggregate({
    where: { productId: input.productId, deletedAt: null },
    _max: { sortOrder: true },
  });
  return db.productOption.create({
    data: {
      productId: input.productId,
      name: input.name,
      priceDeltaTtc: input.priceDeltaTtc ?? 0,
      sortOrder: (maxSort._max.sortOrder ?? -1) + 1,
    },
    select: optionSelect,
  });
}

export async function updateProductOption(
  db: PrismaClient,
  input: {
    id: string;
    name?: string;
    priceDeltaTtc?: number;
  },
) {
  const existing = await db.productOption.findFirst({
    where: { id: input.id, deletedAt: null },
  });
  if (!existing) {
    throw new Error("NOT_FOUND");
  }
  const data: Prisma.ProductOptionUpdateInput = {};
  if (input.name !== undefined) data.name = input.name;
  if (input.priceDeltaTtc !== undefined) {
    data.priceDeltaTtc = input.priceDeltaTtc;
  }
  return db.productOption.update({
    where: { id: input.id },
    data,
    select: optionSelect,
  });
}

export async function softDeleteOption(
  db: PrismaClient,
  input: { id: string },
) {
  const existing = await db.productOption.findFirst({
    where: { id: input.id, deletedAt: null },
  });
  if (!existing) {
    throw new Error("NOT_FOUND");
  }
  await db.productOption.update({
    where: { id: input.id },
    data: { deletedAt: new Date() },
  });
}
