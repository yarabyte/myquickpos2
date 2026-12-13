import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hashToken } from "@/lib/crypto-token";
import {
  CUSTOMER_ACTIVATION_TTL_MS,
  consumeCustomerActivationToken,
  issueCustomerActivationToken,
} from "@/server/services/customer-activation-token";

type TokenRow = {
  id: string;
  customerId: string;
  tokenHash: string;
  expiresAt: Date;
  consumedAt: Date | null;
  customer: {
    id: string;
    userId: string | null;
    anonymizedAt: Date | null;
    deletedAt: Date | null;
  };
};

function makeDb(row: TokenRow | null) {
  const store = { row };
  const db = {
    customerActivationToken: {
      create: vi.fn(
        async ({
          data,
        }: {
          data: Omit<TokenRow, "id" | "consumedAt" | "customer">;
        }) => {
          store.row = {
            id: "tok-1",
            consumedAt: null,
            customer: {
              id: data.customerId,
              userId: "user-1",
              anonymizedAt: null,
              deletedAt: null,
            },
            ...data,
          };
          return store.row;
        },
      ),
      findUnique: vi.fn(async ({ where }: { where: { tokenHash: string } }) => {
        if (!store.row || store.row.tokenHash !== where.tokenHash) return null;
        return store.row;
      }),
      updateMany: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string; consumedAt: null; expiresAt: { gt: Date } };
          data: { consumedAt: Date };
        }) => {
          if (
            !store.row ||
            store.row.id !== where.id ||
            store.row.consumedAt !== null ||
            store.row.expiresAt <= where.expiresAt.gt
          ) {
            return { count: 0 };
          }
          store.row = { ...store.row, consumedAt: data.consumedAt };
          return { count: 1 };
        },
      ),
    },
    $transaction: vi.fn(async (fn: (tx: typeof db) => Promise<unknown>) =>
      fn(db),
    ),
  };
  return { db, store };
}

describe("customer activation token", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-13T12:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("émet un jeton opaque et ne stocke que le hash", async () => {
    const { db } = makeDb(null);
    const token = await issueCustomerActivationToken(db as never, "cust-1");
    expect(token.length).toBeGreaterThanOrEqual(40);
    expect(db.customerActivationToken.create).toHaveBeenCalledWith({
      data: {
        customerId: "cust-1",
        tokenHash: hashToken(token),
        expiresAt: new Date(Date.now() + CUSTOMER_ACTIVATION_TTL_MS),
      },
    });
    expect(
      JSON.stringify(db.customerActivationToken.create.mock.calls),
    ).not.toContain(token);
  });

  it("active le compte avec un jeton valide", async () => {
    const token = "a".repeat(43);
    const { db } = makeDb({
      id: "tok-1",
      customerId: "cust-1",
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + 60_000),
      consumedAt: null,
      customer: {
        id: "cust-1",
        userId: "user-1",
        anonymizedAt: null,
        deletedAt: null,
      },
    });
    await expect(
      consumeCustomerActivationToken(db as never, token),
    ).resolves.toEqual({ customerId: "cust-1", userId: "user-1" });
  });

  it("refuse le rejeu du même jeton", async () => {
    const token = "b".repeat(43);
    const { db } = makeDb({
      id: "tok-1",
      customerId: "cust-1",
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + 60_000),
      consumedAt: null,
      customer: {
        id: "cust-1",
        userId: "user-1",
        anonymizedAt: null,
        deletedAt: null,
      },
    });
    expect(await consumeCustomerActivationToken(db as never, token)).toEqual({
      customerId: "cust-1",
      userId: "user-1",
    });
    expect(await consumeCustomerActivationToken(db as never, token)).toBeNull();
  });

  it("refuse un jeton expiré, inconnu ou déjà consommé de la même façon", async () => {
    const expired = "c".repeat(43);
    const { db: expiredDb } = makeDb({
      id: "tok-1",
      customerId: "cust-1",
      tokenHash: hashToken(expired),
      expiresAt: new Date(Date.now() - 1),
      consumedAt: null,
      customer: {
        id: "cust-1",
        userId: "user-1",
        anonymizedAt: null,
        deletedAt: null,
      },
    });
    expect(
      await consumeCustomerActivationToken(expiredDb as never, expired),
    ).toBeNull();

    const { db: missingDb } = makeDb(null);
    expect(
      await consumeCustomerActivationToken(missingDb as never, "d".repeat(43)),
    ).toBeNull();
  });
});
