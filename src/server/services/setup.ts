import type { PrismaClient } from "@prisma/client";
import { audit } from "@/lib/audit";
import { normalizePhone } from "@/lib/phone";
import { phoneFieldsForUser } from "@/lib/user-phone";
import { hashPin } from "@/server/services/pin";
import {
  generateRecoveryCodes,
  storeRecoveryCodes,
} from "@/server/services/recovery";

export class SetupAlreadyCompletedError extends Error {
  constructor() {
    super("Installation déjà terminée");
    this.name = "SetupAlreadyCompletedError";
  }
}

export async function completeSetup(
  db: PrismaClient,
  input: {
    adminPhone: string;
    adminFirstName: string;
    adminLastName: string;
    adminPin: string;
    name: string;
    primary: string;
    secondary: string;
    accent: string;
    legalName?: string;
    niu?: string;
    rccm?: string;
    address?: string;
    phone?: string;
    taxRegime?: string;
    vatRateBps?: number;
    ip?: string | null;
  },
): Promise<{ recoveryCodes: string[]; adminId: string }> {
  const phone = normalizePhone(input.adminPhone);
  if (!phone) {
    throw new Error("Téléphone admin invalide");
  }

  return db.$transaction(async (tx) => {
    await tx.settings.upsert({
      where: { id: "default" },
      create: { id: "default" },
      update: {},
    });

    const locked = await tx.$queryRaw<
      Array<{ installCompletedAt: Date | null }>
    >`
      SELECT "installCompletedAt" FROM "Settings" WHERE id = 'default' FOR UPDATE
    `;
    if (locked[0]?.installCompletedAt) {
      throw new SetupAlreadyCompletedError();
    }

    const pinHash = await hashPin(input.adminPin);
    const admin = await tx.user.create({
      data: {
        ...phoneFieldsForUser(phone),
        firstName: input.adminFirstName,
        lastName: input.adminLastName,
        name: `${input.adminFirstName} ${input.adminLastName}`,
        role: "ADMIN",
        pinHash,
        isActive: true,
      },
    });

    await tx.settings.update({
      where: { id: "default" },
      data: {
        name: input.name,
        primary: input.primary,
        secondary: input.secondary,
        accent: input.accent,
        vatRateBps: input.vatRateBps ?? 1925,
        installCompletedAt: new Date(),
        ...(input.legalName !== undefined
          ? { legalName: input.legalName }
          : {}),
        ...(input.niu !== undefined ? { niu: input.niu } : {}),
        ...(input.rccm !== undefined ? { rccm: input.rccm } : {}),
        ...(input.address !== undefined ? { address: input.address } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
        ...(input.taxRegime !== undefined
          ? { taxRegime: input.taxRegime }
          : {}),
      },
    });

    const recoveryCodes = generateRecoveryCodes(10);
    await storeRecoveryCodes(
      tx as unknown as PrismaClient,
      admin.id,
      recoveryCodes,
    );

    await audit(
      {
        actorId: admin.id,
        ip: input.ip ?? null,
        action: "setup.completed",
        entityType: "Settings",
        entityId: "default",
        after: { name: input.name },
      },
      tx as unknown as PrismaClient,
    );

    return { recoveryCodes, adminId: admin.id };
  });
}
