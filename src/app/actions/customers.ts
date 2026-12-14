"use server";

import { z } from "zod";
import { createAction } from "@/lib/action";
import { prisma } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { logger } from "@/lib/logger";
import { maskPhoneDisplay } from "@/lib/phone";
import { Permission } from "@/lib/rbac";
import { buildActionContext } from "@/lib/session";
import { verifyCustomerQr } from "@/server/domain/customer-qr";
import {
  anonymizeCustomer,
  createExpressCustomer,
  getCustomerAdminDetail,
  listCustomers,
  searchCustomers,
  updateCustomer,
} from "@/server/services/customers";
import { QueuedWhatsAppSender } from "@/server/services/whatsapp";

const sender = new QueuedWhatsAppSender(prisma);

export const searchCustomersAction = createAction({
  name: "searchCustomers",
  permission: Permission.CUSTOMER_READ,
  schema: z
    .object({
      query: z.string().min(2).max(80),
      limit: z.number().int().min(1).max(20).optional(),
    })
    .strict(),
  getContext: buildActionContext,
  handler: async (input) => {
    return searchCustomers(prisma, input.query, input.limit ?? 10);
  },
});

export const listCustomersAction = createAction({
  name: "listCustomers",
  permission: Permission.CUSTOMER_READ,
  schema: z
    .object({
      search: z.string().max(80).optional(),
      tag: z.string().max(40).optional(),
      take: z.number().int().min(1).max(100).optional(),
      skip: z.number().int().min(0).optional(),
    })
    .strict(),
  getContext: buildActionContext,
  handler: async (input) =>
    listCustomers(prisma, {
      ...(input.search !== undefined ? { search: input.search } : {}),
      ...(input.tag !== undefined ? { tag: input.tag } : {}),
      ...(input.take !== undefined ? { take: input.take } : {}),
      ...(input.skip !== undefined ? { skip: input.skip } : {}),
    }),
});

export const getCustomerDetailAction = createAction({
  name: "getCustomerDetail",
  permission: Permission.CUSTOMER_READ,
  schema: z.object({ id: z.string().min(1).max(64) }).strict(),
  getContext: buildActionContext,
  handler: async (input) => {
    try {
      const detail = await getCustomerAdminDetail(prisma, input.id);
      return { ok: true as const, detail };
    } catch (error) {
      const reason = error instanceof Error ? error.message : "ERROR";
      if (reason === "NOT_FOUND") {
        return { ok: false as const, reason: "NOT_FOUND" as const };
      }
      logger.error(
        { err: error, customerId: input.id },
        "customer admin detail action failed",
      );
      throw error;
    }
  },
});

export const getCustomerAction = createAction({
  name: "getCustomer",
  permission: Permission.CUSTOMER_READ,
  schema: z.object({ id: z.string().min(1) }).strict(),
  getContext: buildActionContext,
  handler: async (input) => {
    const customer = await prisma.customer.findFirst({
      where: { id: input.id, anonymizedAt: null, deletedAt: null },
      include: {
        consents: { orderBy: { at: "desc" }, take: 20 },
      },
    });
    if (!customer) {
      throw new Error("NOT_FOUND");
    }
    return {
      id: customer.id,
      customerNumber: customer.customerNumber,
      firstName: customer.firstName,
      lastName: customer.lastName,
      phone: customer.phone,
      phoneMasked: maskPhoneDisplay(customer.phone),
      tags: customer.tags,
      birthDay: customer.birthDay,
      birthMonth: customer.birthMonth,
      source: customer.source,
      createdAt: customer.createdAt,
      consents: customer.consents,
    };
  },
});

export const updateCustomerAction = createAction({
  name: "updateCustomer",
  permission: Permission.CUSTOMER_MANAGE,
  auditAction: "customer.updated",
  schema: z
    .object({
      id: z.string().min(1),
      firstName: z.string().min(1).max(60),
      lastName: z.string().min(1).max(60),
      phone: z.string().min(8).max(20),
      tags: z.array(z.string().min(1).max(40)).max(20).optional(),
    })
    .strict(),
  getContext: buildActionContext,
  handler: async (input) => {
    try {
      const updated = await updateCustomer(prisma, {
        customerId: input.id,
        firstName: input.firstName,
        lastName: input.lastName,
        phone: input.phone,
        ...(input.tags !== undefined ? { tags: input.tags } : {}),
      });
      return {
        ok: true as const,
        id: updated.id,
        customerNumber: updated.customerNumber,
      };
    } catch (error) {
      const reason = error instanceof Error ? error.message : "ERROR";
      if (
        reason === "INVALID_PHONE" ||
        reason === "PHONE_TAKEN" ||
        reason === "PHONE_STAFF" ||
        reason === "NOT_FOUND" ||
        reason === "BAD_REQUEST"
      ) {
        return { ok: false as const, reason };
      }
      throw error;
    }
  },
});

export const anonymizeCustomerAction = createAction({
  name: "anonymizeCustomer",
  permission: Permission.CUSTOMER_MANAGE,
  auditAction: "customer.anonymize",
  schema: z.object({ id: z.string().min(1) }).strict(),
  getContext: buildActionContext,
  handler: async (input) => {
    try {
      await anonymizeCustomer(prisma, input.id);
      return { ok: true as const };
    } catch (error) {
      const reason = error instanceof Error ? error.message : "ERROR";
      if (reason === "NOT_FOUND") {
        return { ok: false as const, reason };
      }
      throw error;
    }
  },
});

export const resolveCustomerQrAction = createAction({
  name: "resolveCustomerQr",
  permission: Permission.CUSTOMER_READ,
  schema: z.object({ token: z.string().min(10).max(500) }).strict(),
  getContext: buildActionContext,
  handler: async (input) => {
    const verified = verifyCustomerQr(input.token, getEnv().AUTH_SECRET);
    if (!verified.ok) {
      throw new Error(verified.reason);
    }
    const customer = await prisma.customer.findFirst({
      where: {
        id: verified.customerId,
        anonymizedAt: null,
        deletedAt: null,
      },
    });
    if (!customer) {
      throw new Error("NOT_FOUND");
    }
    return {
      id: customer.id,
      customerNumber: customer.customerNumber,
      firstName: customer.firstName,
      lastName: customer.lastName,
    };
  },
});

export const createExpressCustomerAction = createAction({
  name: "createExpressCustomer",
  permission: Permission.CUSTOMER_MANAGE,
  auditAction: "customer.express_create",
  schema: z
    .object({
      phone: z.string().min(8).max(20),
      firstName: z.string().min(1).max(60),
      lastName: z.string().min(1).max(60),
    })
    .strict(),
  getContext: buildActionContext,
  handler: async (input) => {
    try {
      const created = await createExpressCustomer(prisma, sender, input);
      return {
        ok: true as const,
        id: created.customer.id,
        customerNumber: created.customer.customerNumber,
      };
    } catch (error) {
      const reason = error instanceof Error ? error.message : "ERROR";
      if (
        reason === "INVALID_PHONE" ||
        reason === "PHONE_TAKEN" ||
        reason === "PHONE_STAFF"
      ) {
        return { ok: false as const, reason };
      }
      throw error;
    }
  },
});

export const exportCustomersCsvAction = createAction({
  name: "exportCustomersCsv",
  permission: Permission.CUSTOMER_EXPORT,
  auditAction: "customer.export_csv",
  schema: z.object({}).strict(),
  getContext: buildActionContext,
  handler: async () => {
    const rows = await prisma.customer.findMany({
      where: { anonymizedAt: null, deletedAt: null },
      orderBy: { createdAt: "asc" },
    });
    const header = "customerNumber,firstName,lastName,phone,tags,createdAt";
    const lines = rows.map((r) =>
      [
        r.customerNumber ?? "",
        r.firstName ?? "",
        r.lastName ?? "",
        r.phone,
        r.tags.join("|"),
        r.createdAt.toISOString(),
      ]
        .map((c) => `"${String(c).replace(/"/g, '""')}"`)
        .join(","),
    );
    return { csv: [header, ...lines].join("\n"), count: rows.length };
  },
});
