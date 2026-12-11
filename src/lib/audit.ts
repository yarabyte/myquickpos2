import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma as defaultPrisma } from "@/lib/db";

export type AuditInput = {
  actorId?: string | null;
  validatorId?: string | null;
  deviceId?: string | null;
  ip?: string | null;
  action: string;
  entityType?: string | null;
  entityId?: string | null;
  before?: Prisma.InputJsonValue | null;
  after?: Prisma.InputJsonValue | null;
  reason?: string | null;
};

export async function audit(
  input: AuditInput,
  db: PrismaClient = defaultPrisma,
): Promise<void> {
  await db.auditLog.create({
    data: {
      actorId: input.actorId ?? null,
      validatorId: input.validatorId ?? null,
      deviceId: input.deviceId ?? null,
      ip: input.ip ?? null,
      action: input.action,
      entityType: input.entityType ?? null,
      entityId: input.entityId ?? null,
      before: input.before ?? undefined,
      after: input.after ?? undefined,
      reason: input.reason ?? null,
    } as Prisma.AuditLogCreateInput,
  });
}
