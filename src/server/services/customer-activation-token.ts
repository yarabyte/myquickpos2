import type { Prisma, PrismaClient } from "@prisma/client";
import {
  generateOpaqueToken,
  hashToken,
  tokenMatches,
} from "@/lib/crypto-token";
import { CUSTOMER_ACTIVATION_TTL_MS } from "@/server/domain/customer-activation";

type DbClient = PrismaClient | Prisma.TransactionClient;

export { CUSTOMER_ACTIVATION_TTL_MS };

export async function issueCustomerActivationToken(
  db: DbClient,
  customerId: string,
): Promise<string> {
  const token = generateOpaqueToken(32);
  await db.customerActivationToken.create({
    data: {
      customerId,
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + CUSTOMER_ACTIVATION_TTL_MS),
    },
  });
  return token;
}

export async function consumeCustomerActivationToken(
  db: PrismaClient,
  rawToken: string,
): Promise<{ customerId: string; userId: string } | null> {
  const tokenHash = hashToken(rawToken);
  const now = new Date();

  return db.$transaction(async (tx) => {
    const row = await tx.customerActivationToken.findUnique({
      where: { tokenHash },
      include: {
        customer: {
          select: {
            id: true,
            userId: true,
            anonymizedAt: true,
            deletedAt: true,
          },
        },
      },
    });
    if (!row || !tokenMatches(rawToken, row.tokenHash)) {
      return null;
    }
    if (row.consumedAt || row.expiresAt <= now) {
      return null;
    }
    if (
      !row.customer.userId ||
      row.customer.anonymizedAt ||
      row.customer.deletedAt
    ) {
      return null;
    }

    const claimed = await tx.customerActivationToken.updateMany({
      where: {
        id: row.id,
        consumedAt: null,
        expiresAt: { gt: now },
      },
      data: { consumedAt: now },
    });
    if (claimed.count !== 1) {
      return null;
    }

    return { customerId: row.customer.id, userId: row.customer.userId };
  });
}
