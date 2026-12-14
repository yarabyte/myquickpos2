import { execSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";

export type TestDatabase = {
  prisma: PrismaClient;
  connectionString: string;
  stop: () => Promise<void>;
};

let shared: TestDatabase | undefined;

async function startContainer(): Promise<{
  connectionString: string;
  stop: () => Promise<void>;
}> {
  if (process.env.TEST_DATABASE_URL) {
    return {
      connectionString: process.env.TEST_DATABASE_URL,
      stop: async () => {
        /* external DB managed by CI / developer */
      },
    };
  }

  try {
    const { PostgreSqlContainer } = await import("@testcontainers/postgresql");
    const container = await new PostgreSqlContainer(
      "postgres:16-alpine",
    ).start();
    return {
      connectionString: container.getConnectionUri(),
      stop: async () => {
        await container.stop();
      },
    };
  } catch (error) {
    throw new Error(
      `Impossible de démarrer PostgreSQL de test (Docker requis, ou définissez TEST_DATABASE_URL). ${(error as Error).message}`,
    );
  }
}

function applyMigrations(connectionString: string): void {
  execSync("pnpm exec prisma migrate deploy", {
    env: { ...process.env, DATABASE_URL: connectionString },
    stdio: "inherit",
  });
}

/**
 * Wipe POS / sync tables between tests.
 * Temporarily disables Ticket immutability trigger (append-only in prod).
 */
export async function resetPosTables(prisma: PrismaClient): Promise<void> {
  await prisma.$executeRawUnsafe(
    `ALTER TABLE "Ticket" DISABLE TRIGGER ticket_no_delete`,
  );
  await prisma.$executeRawUnsafe(
    `ALTER TABLE "Ticket" DISABLE TRIGGER ticket_no_update`,
  );
  await prisma.$executeRawUnsafe(
    `ALTER TABLE "LoyaltyLedger" DISABLE TRIGGER loyalty_ledger_immutable`,
  );
  try {
    await prisma.payment.deleteMany();
    await prisma.printJob.deleteMany();
    await prisma.ticket.deleteMany();
    await prisma.discount.deleteMany();
    await prisma.orderLine.deleteMany();
    await prisma.order.deleteMany();
    await prisma.cashSession.deleteMany();
    await prisma.syncOperation.deleteMany();
    // Loyalty / vouchers may reference products — clear before catalog wipe.
    await prisma.voucherTransfer.deleteMany();
    await prisma.voucher.deleteMany();
    await prisma.loyaltyLedger.deleteMany();
    await prisma.productOption.deleteMany();
    await prisma.product.deleteMany();
    await prisma.category.deleteMany();
    await prisma.table.deleteMany();
    await prisma.zone.deleteMany();
  } finally {
    await prisma.$executeRawUnsafe(
      `ALTER TABLE "Ticket" ENABLE TRIGGER ticket_no_delete`,
    );
    await prisma.$executeRawUnsafe(
      `ALTER TABLE "Ticket" ENABLE TRIGGER ticket_no_update`,
    );
    await prisma.$executeRawUnsafe(
      `ALTER TABLE "LoyaltyLedger" ENABLE TRIGGER loyalty_ledger_immutable`,
    );
  }
}

/** Start (or reuse) a migrated PostgreSQL for integration tests. */
export async function getTestDatabase(): Promise<TestDatabase> {
  if (shared) {
    return shared;
  }

  const { connectionString, stop } = await startContainer();
  applyMigrations(connectionString);

  const prisma = new PrismaClient({
    datasources: { db: { url: connectionString } },
  });
  await prisma.$connect();

  shared = {
    prisma,
    connectionString,
    stop: async () => {
      await prisma.$disconnect();
      await stop();
      shared = undefined;
    },
  };

  return shared;
}

type RollbackMarker<T> = {
  isRollback: true;
  result: T;
};

function isRollbackMarker<T>(error: unknown): error is RollbackMarker<T> {
  return (
    typeof error === "object" &&
    error !== null &&
    "isRollback" in error &&
    (error as RollbackMarker<T>).isRollback === true &&
    "result" in error
  );
}

/**
 * Run work inside a transaction that always rolls back (test isolation).
 * Nested queries must use the interactive transaction client.
 */
export async function withRollback<T>(
  prisma: PrismaClient,
  work: (tx: PrismaClient) => Promise<T>,
): Promise<T> {
  try {
    await prisma.$transaction(async (tx) => {
      const result = await work(tx as unknown as PrismaClient);
      const marker: RollbackMarker<T> = { isRollback: true, result };
      throw marker;
    });
    throw new Error("withRollback: transaction unexpectedly committed");
  } catch (error: unknown) {
    if (isRollbackMarker<T>(error)) {
      return error.result;
    }
    throw error;
  }
}
