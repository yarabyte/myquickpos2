"use server";

import { z } from "zod";
import { createAction } from "@/lib/action";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { Permission } from "@/lib/rbac";
import { buildActionContext } from "@/lib/session";
import * as catalog from "@/server/services/catalog";

export const listCategoriesAction = createAction({
  name: "listCategories",
  schema: z.object({}).strict(),
  permission: Permission.CATALOG_MANAGE,
  getContext: buildActionContext,
  handler: async () => catalog.listCategories(prisma),
});

export const createCategoryAction = createAction({
  name: "createCategory",
  schema: z.object({ name: z.string().min(1).max(120) }).strict(),
  permission: Permission.CATALOG_MANAGE,
  auditAction: "catalog.category_created",
  getContext: buildActionContext,
  handler: async (input) => catalog.createCategory(prisma, input),
});

export const updateCategoryAction = createAction({
  name: "updateCategory",
  schema: z
    .object({ id: z.string().min(1), name: z.string().min(1).max(120) })
    .strict(),
  permission: Permission.CATALOG_MANAGE,
  auditAction: "catalog.category_updated",
  getContext: buildActionContext,
  handler: async (input) => catalog.updateCategory(prisma, input),
});

export const reorderCategoriesAction = createAction({
  name: "reorderCategories",
  schema: z.object({ orderedIds: z.array(z.string().min(1)).min(1) }).strict(),
  permission: Permission.CATALOG_MANAGE,
  getContext: buildActionContext,
  handler: async (input) => catalog.reorderCategories(prisma, input),
});

export const softDeleteCategoryAction = createAction({
  name: "softDeleteCategory",
  schema: z.object({ id: z.string().min(1) }).strict(),
  permission: Permission.CATALOG_MANAGE,
  auditAction: "catalog.category_deleted",
  getContext: buildActionContext,
  handler: async (input) => catalog.softDeleteCategory(prisma, input),
});

export const listProductsAction = createAction({
  name: "listProducts",
  schema: z.object({ categoryId: z.string().min(1).optional() }).strict(),
  permission: Permission.CATALOG_MANAGE,
  getContext: buildActionContext,
  handler: async (input) =>
    catalog.listProducts(
      prisma,
      input.categoryId ? { categoryId: input.categoryId } : undefined,
    ),
});

export const createProductAction = createAction({
  name: "createProduct",
  schema: z
    .object({
      categoryId: z.string().min(1),
      name: z.string().min(1).max(120),
      priceTtc: z.number().int().nonnegative(),
      vatRateBp: z.number().int().min(0).max(10_000).optional(),
      kind: z.enum(["STANDARD", "BUFFET"]).optional(),
      outlet: z.enum(["SALLE", "BAR", "BOTH"]).optional(),
    })
    .strict(),
  permission: Permission.CATALOG_MANAGE,
  auditAction: "catalog.product_created",
  getContext: buildActionContext,
  handler: async (input) =>
    catalog.createProduct(prisma, {
      categoryId: input.categoryId,
      name: input.name,
      priceTtc: input.priceTtc,
      ...(input.vatRateBp !== undefined ? { vatRateBp: input.vatRateBp } : {}),
      ...(input.kind !== undefined ? { kind: input.kind } : {}),
      ...(input.outlet !== undefined ? { outlet: input.outlet } : {}),
    }),
});

export const updateProductAction = createAction({
  name: "updateProduct",
  schema: z
    .object({
      id: z.string().min(1),
      name: z.string().min(1).max(120).optional(),
      priceTtc: z.number().int().nonnegative().optional(),
      vatRateBp: z.number().int().min(0).max(10_000).optional(),
      kind: z.enum(["STANDARD", "BUFFET"]).optional(),
      outlet: z.enum(["SALLE", "BAR", "BOTH"]).optional(),
      categoryId: z.string().min(1).optional(),
    })
    .strict(),
  permission: Permission.CATALOG_MANAGE,
  getContext: buildActionContext,
  handler: async (input, ctx) => {
    const result = await catalog.updateProduct(prisma, {
      id: input.id,
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.priceTtc !== undefined ? { priceTtc: input.priceTtc } : {}),
      ...(input.vatRateBp !== undefined ? { vatRateBp: input.vatRateBp } : {}),
      ...(input.kind !== undefined ? { kind: input.kind } : {}),
      ...(input.outlet !== undefined ? { outlet: input.outlet } : {}),
      ...(input.categoryId !== undefined
        ? { categoryId: input.categoryId }
        : {}),
    });
    if (result.priceChange) {
      await audit({
        actorId: ctx.user.id,
        deviceId: ctx.deviceId,
        ip: ctx.ip,
        action: "catalog.product_price_changed",
        entityType: "Product",
        entityId: input.id,
        before: { priceTtc: result.priceChange.before },
        after: { priceTtc: result.priceChange.after },
      });
    }
    return result.product;
  },
});

export const toggleAvailabilityAction = createAction({
  name: "toggleProductAvailability",
  schema: z
    .object({
      id: z.string().min(1),
      isAvailable: z.boolean(),
    })
    .strict(),
  permission: Permission.CATALOG_MANAGE,
  auditAction: "catalog.product_availability",
  getContext: buildActionContext,
  handler: async (input) => catalog.toggleAvailability(prisma, input),
});

export const softDeleteProductAction = createAction({
  name: "softDeleteProduct",
  schema: z.object({ id: z.string().min(1) }).strict(),
  permission: Permission.CATALOG_MANAGE,
  auditAction: "catalog.product_deleted",
  getContext: buildActionContext,
  handler: async (input) => catalog.softDeleteProduct(prisma, input),
});

export const reorderProductsAction = createAction({
  name: "reorderProducts",
  schema: z
    .object({
      categoryId: z.string().min(1),
      orderedIds: z.array(z.string().min(1)).min(1),
    })
    .strict(),
  permission: Permission.CATALOG_MANAGE,
  getContext: buildActionContext,
  handler: async (input) => catalog.reorderProducts(prisma, input),
});

export const createProductOptionAction = createAction({
  name: "createProductOption",
  schema: z
    .object({
      productId: z.string().min(1),
      name: z.string().min(1).max(80),
      priceDeltaTtc: z.number().int().nonnegative().optional(),
    })
    .strict(),
  permission: Permission.CATALOG_MANAGE,
  auditAction: "catalog.option_created",
  getContext: buildActionContext,
  handler: async (input) =>
    catalog.createProductOption(prisma, {
      productId: input.productId,
      name: input.name,
      ...(input.priceDeltaTtc !== undefined
        ? { priceDeltaTtc: input.priceDeltaTtc }
        : {}),
    }),
});

export const updateProductOptionAction = createAction({
  name: "updateProductOption",
  schema: z
    .object({
      id: z.string().min(1),
      name: z.string().min(1).max(80).optional(),
      priceDeltaTtc: z.number().int().nonnegative().optional(),
    })
    .strict(),
  permission: Permission.CATALOG_MANAGE,
  auditAction: "catalog.option_updated",
  getContext: buildActionContext,
  handler: async (input) =>
    catalog.updateProductOption(prisma, {
      id: input.id,
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.priceDeltaTtc !== undefined
        ? { priceDeltaTtc: input.priceDeltaTtc }
        : {}),
    }),
});

export const softDeleteOptionAction = createAction({
  name: "softDeleteProductOption",
  schema: z.object({ id: z.string().min(1) }).strict(),
  permission: Permission.CATALOG_MANAGE,
  auditAction: "catalog.option_deleted",
  getContext: buildActionContext,
  handler: async (input) => catalog.softDeleteOption(prisma, input),
});
