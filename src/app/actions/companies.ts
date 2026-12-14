"use server";

import { z } from "zod";
import { createAction } from "@/lib/action";
import { prisma } from "@/lib/db";
import { Permission } from "@/lib/rbac";
import { buildActionContext } from "@/lib/session";
import type { Money } from "@/lib/money";
import {
  addContact,
  attachCompanyToOrder,
  checkCompanyCredit,
  createCompany,
  getCompany,
  listCompanies,
  removeContact,
  softDeleteCompany,
  updateCompany,
  updateContact,
} from "@/server/services/companies";

export const listCompaniesAction = createAction({
  name: "listCompanies",
  permission: Permission.COMPANY_MANAGE,
  schema: z
    .object({
      query: z.string().max(120).optional(),
      take: z.number().int().min(1).max(100).optional(),
      skip: z.number().int().min(0).optional(),
    })
    .strict(),
  getContext: buildActionContext,
  handler: async (input) =>
    listCompanies(prisma, {
      ...(input.query ? { query: input.query } : {}),
      ...(input.take !== undefined ? { take: input.take } : {}),
      ...(input.skip !== undefined ? { skip: input.skip } : {}),
    }),
});

export const getCompanyAction = createAction({
  name: "getCompany",
  permission: Permission.COMPANY_MANAGE,
  schema: z.object({ id: z.string().min(1) }).strict(),
  getContext: buildActionContext,
  handler: async (input) => getCompany(prisma, input.id),
});

export const createCompanyAction = createAction({
  name: "createCompany",
  permission: Permission.COMPANY_MANAGE,
  auditAction: "company.create",
  schema: z
    .object({
      legalName: z.string().min(1).max(200),
      niu: z.string().max(80).optional(),
      address: z.string().max(500).optional(),
      paymentTermsDays: z.number().int().min(0).max(365).optional(),
      creditLimit: z.number().int().min(0).nullable().optional(),
    })
    .strict(),
  getContext: buildActionContext,
  handler: async (input) =>
    createCompany(prisma, {
      legalName: input.legalName,
      ...(input.niu !== undefined ? { niu: input.niu } : {}),
      ...(input.address !== undefined ? { address: input.address } : {}),
      ...(input.paymentTermsDays !== undefined
        ? { paymentTermsDays: input.paymentTermsDays }
        : {}),
      ...(input.creditLimit !== undefined
        ? { creditLimit: input.creditLimit }
        : {}),
    }),
});

export const updateCompanyAction = createAction({
  name: "updateCompany",
  permission: Permission.COMPANY_MANAGE,
  auditAction: "company.update",
  schema: z
    .object({
      id: z.string().min(1),
      legalName: z.string().min(1).max(200).optional(),
      niu: z.string().max(80).nullable().optional(),
      address: z.string().max(500).nullable().optional(),
      paymentTermsDays: z.number().int().min(0).max(365).optional(),
      creditLimit: z.number().int().min(0).nullable().optional(),
    })
    .strict(),
  getContext: buildActionContext,
  handler: async (input) => {
    const { id, ...rest } = input;
    return updateCompany(prisma, id, {
      ...(rest.legalName !== undefined ? { legalName: rest.legalName } : {}),
      ...(rest.niu !== undefined ? { niu: rest.niu } : {}),
      ...(rest.address !== undefined ? { address: rest.address } : {}),
      ...(rest.paymentTermsDays !== undefined
        ? { paymentTermsDays: rest.paymentTermsDays }
        : {}),
      ...(rest.creditLimit !== undefined
        ? { creditLimit: rest.creditLimit }
        : {}),
    });
  },
});

export const softDeleteCompanyAction = createAction({
  name: "softDeleteCompany",
  permission: Permission.COMPANY_MANAGE,
  auditAction: "company.delete",
  schema: z.object({ id: z.string().min(1) }).strict(),
  getContext: buildActionContext,
  handler: async (input) => {
    await softDeleteCompany(prisma, input.id);
    return { ok: true as const };
  },
});

export const addCompanyContactAction = createAction({
  name: "addCompanyContact",
  permission: Permission.COMPANY_MANAGE,
  auditAction: "company.contact_add",
  schema: z
    .object({
      companyId: z.string().min(1),
      name: z.string().min(1).max(120),
      phone: z.string().min(5).max(30),
      email: z.string().email().max(200).optional(),
      isPrimary: z.boolean().optional(),
    })
    .strict(),
  getContext: buildActionContext,
  handler: async (input) =>
    addContact(prisma, {
      companyId: input.companyId,
      name: input.name,
      phone: input.phone,
      ...(input.email !== undefined ? { email: input.email } : {}),
      ...(input.isPrimary !== undefined ? { isPrimary: input.isPrimary } : {}),
    }),
});

export const updateCompanyContactAction = createAction({
  name: "updateCompanyContact",
  permission: Permission.COMPANY_MANAGE,
  auditAction: "company.contact_update",
  schema: z
    .object({
      contactId: z.string().min(1),
      name: z.string().min(1).max(120).optional(),
      phone: z.string().min(5).max(30).optional(),
      email: z.string().email().max(200).nullable().optional(),
      isPrimary: z.boolean().optional(),
    })
    .strict(),
  getContext: buildActionContext,
  handler: async (input) =>
    updateContact(prisma, {
      contactId: input.contactId,
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.phone !== undefined ? { phone: input.phone } : {}),
      ...(input.email !== undefined ? { email: input.email } : {}),
      ...(input.isPrimary !== undefined ? { isPrimary: input.isPrimary } : {}),
    }),
});

export const addContactAction = addCompanyContactAction;

export const attachCompanyToOrderAction = createAction({
  name: "attachCompanyToOrder",
  permission: Permission.PAYMENT_COLLECT,
  auditAction: "order.attach_company",
  schema: z
    .object({
      orderId: z.string().min(1),
      companyId: z.string().min(1),
      expectedVersion: z.number().int().min(1),
    })
    .strict(),
  getContext: buildActionContext,
  handler: async (input) => {
    await attachCompanyToOrder(prisma, input);
    return { ok: true as const };
  },
});

export const checkCompanyCreditAction = createAction({
  name: "checkCompanyCredit",
  permission: Permission.PAYMENT_COLLECT,
  schema: z
    .object({
      companyId: z.string().min(1),
      additionalAmount: z.number().int().min(0),
    })
    .strict(),
  getContext: buildActionContext,
  handler: async (input) =>
    checkCompanyCredit(prisma, {
      companyId: input.companyId,
      additionalAmount: input.additionalAmount as Money,
    }),
});

export const removeCompanyContactAction = createAction({
  name: "removeCompanyContact",
  permission: Permission.COMPANY_MANAGE,
  auditAction: "company.contact_remove",
  schema: z.object({ contactId: z.string().min(1) }).strict(),
  getContext: buildActionContext,
  handler: async (input) => {
    await removeContact(prisma, input.contactId);
    return { ok: true as const };
  },
});
