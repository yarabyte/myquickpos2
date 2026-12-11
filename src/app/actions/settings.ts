"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createAction } from "@/lib/action";
import { prisma } from "@/lib/db";
import { Permission } from "@/lib/rbac";
import { buildActionContext } from "@/lib/session";
import { meetsWcagAa, pickForeground } from "@/server/domain/branding";

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);

export const updateBrandingAction = createAction({
  name: "updateBranding",
  schema: z
    .object({
      name: z.string().min(1).max(120),
      primary: hex,
      secondary: hex,
      accent: hex,
      logoUrl: z.string().url().optional(),
      logoMonoUrl: z.string().url().optional(),
      vatRateBps: z.number().int().min(0).max(10_000).optional(),
      receiptFooter: z.string().max(500).optional(),
      legalName: z.string().max(200).optional(),
      niu: z.string().max(50).optional(),
      rccm: z.string().max(50).optional(),
      address: z.string().max(300).optional(),
      phone: z.string().max(30).optional(),
      taxRegime: z.string().max(50).optional(),
    })
    .strict(),
  permission: Permission.SETTINGS_MANAGE,
  auditAction: "settings.branding_update",
  getContext: buildActionContext,
  handler: async (input) => {
    const fg = pickForeground(input.primary);
    if (!meetsWcagAa(fg, input.primary)) {
      throw new Error("BAD_REQUEST");
    }

    const data = {
      name: input.name,
      primary: input.primary,
      secondary: input.secondary,
      accent: input.accent,
      ...(input.logoUrl !== undefined ? { logoUrl: input.logoUrl } : {}),
      ...(input.logoMonoUrl !== undefined
        ? { logoMonoUrl: input.logoMonoUrl }
        : {}),
      ...(input.vatRateBps !== undefined
        ? { vatRateBps: input.vatRateBps }
        : {}),
      ...(input.receiptFooter !== undefined
        ? { receiptFooter: input.receiptFooter }
        : {}),
      ...(input.legalName !== undefined ? { legalName: input.legalName } : {}),
      ...(input.niu !== undefined ? { niu: input.niu } : {}),
      ...(input.rccm !== undefined ? { rccm: input.rccm } : {}),
      ...(input.address !== undefined ? { address: input.address } : {}),
      ...(input.phone !== undefined ? { phone: input.phone } : {}),
      ...(input.taxRegime !== undefined ? { taxRegime: input.taxRegime } : {}),
    };

    const settings = await prisma.settings.upsert({
      where: { id: "default" },
      create: { id: "default", ...data },
      update: data,
    });
    // Branding CSS vars live on the root layout — force a refresh everywhere.
    revalidatePath("/", "layout");
    return settings;
  },
});
