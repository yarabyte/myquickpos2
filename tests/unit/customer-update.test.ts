import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({
  getEnv: () => ({
    OTP_PEPPER: "x".repeat(32),
    AUTH_SECRET: "y".repeat(32),
    APP_URL: "http://localhost:3000",
  }),
}));

vi.mock("@/server/domain/customer-qr", () => ({
  signCustomerQr: () => "qr-token",
}));

import { anonymizeCustomer, updateCustomer } from "@/server/services/customers";

describe("updateCustomer", () => {
  it("refuse un client introuvable", async () => {
    const db = {
      customer: {
        findFirst: vi.fn(async () => null),
      },
    };

    await expect(
      updateCustomer(db as never, {
        customerId: "missing",
        firstName: "A",
        lastName: "B",
        phone: "+237690000001",
      }),
    ).rejects.toThrow("NOT_FOUND");
  });

  it("refuse un numéro déjà utilisé par un autre client", async () => {
    const db = {
      customer: {
        findFirst: vi
          .fn()
          .mockResolvedValueOnce({
            id: "c1",
            userId: "u1",
            phone: "+237690000001",
            anonymizedAt: null,
            deletedAt: null,
          })
          .mockResolvedValueOnce({ id: "c2" }),
      },
      user: { findFirst: vi.fn() },
      $transaction: vi.fn(),
    };

    await expect(
      updateCustomer(db as never, {
        customerId: "c1",
        firstName: "A",
        lastName: "B",
        phone: "+237690000002",
      }),
    ).rejects.toThrow("PHONE_TAKEN");
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it("refuse un numéro staff", async () => {
    const db = {
      customer: {
        findFirst: vi
          .fn()
          .mockResolvedValueOnce({
            id: "c1",
            userId: "u1",
            phone: "+237690000001",
            anonymizedAt: null,
            deletedAt: null,
          })
          .mockResolvedValueOnce(null),
      },
      user: {
        findFirst: vi.fn(async () => ({ id: "staff1", role: "ADMIN" })),
      },
      $transaction: vi.fn(),
    };

    await expect(
      updateCustomer(db as never, {
        customerId: "c1",
        firstName: "A",
        lastName: "B",
        phone: "+237695606060",
      }),
    ).rejects.toThrow("PHONE_STAFF");
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it("met à jour le client et l'utilisateur lié", async () => {
    const updated = {
      id: "c1",
      customerNumber: "MQ-00001",
      firstName: "Ada",
      lastName: "Lovelace",
      phone: "+237690000099",
    };
    const customerUpdate = vi.fn(async () => updated);
    const userUpdate = vi.fn(async () => ({}));

    const db = {
      customer: {
        findFirst: vi
          .fn()
          .mockResolvedValueOnce({
            id: "c1",
            userId: "u1",
            phone: "+237690000001",
            anonymizedAt: null,
            deletedAt: null,
          })
          .mockResolvedValueOnce(null),
      },
      user: {
        findFirst: vi.fn(async () => null),
      },
      $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          customer: { update: customerUpdate },
          user: { update: userUpdate },
        }),
      ),
    };

    const result = await updateCustomer(db as never, {
      customerId: "c1",
      firstName: "Ada",
      lastName: "Lovelace",
      phone: "+237690000099",
    });

    expect(result).toEqual(updated);
    expect(customerUpdate).toHaveBeenCalledWith({
      where: { id: "c1" },
      data: {
        firstName: "Ada",
        lastName: "Lovelace",
        phone: "+237690000099",
      },
    });
    expect(userUpdate).toHaveBeenCalledWith({
      where: { id: "u1" },
      data: expect.objectContaining({
        firstName: "Ada",
        lastName: "Lovelace",
        phone: "+237690000099",
        phoneNumber: "+237690000099",
      }),
    });
  });
});

describe("anonymizeCustomer", () => {
  it("refuse un client déjà anonymisé ou absent", async () => {
    const db = {
      customer: { findFirst: vi.fn(async () => null) },
      $transaction: vi.fn(),
    };

    await expect(anonymizeCustomer(db as never, "c1")).rejects.toThrow(
      "NOT_FOUND",
    );
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it("anonymise le client, désactive l'utilisateur et révoque les sessions", async () => {
    const customerUpdate = vi.fn(async () => ({}));
    const userUpdate = vi.fn(async () => ({}));
    const sessionDeleteMany = vi.fn(async () => ({ count: 1 }));
    const consentCreate = vi.fn(async () => ({}));

    const db = {
      customer: {
        findFirst: vi.fn(async () => ({
          id: "c1abcdefghij",
          userId: "u1",
          phone: "+237690000001",
          anonymizedAt: null,
        })),
      },
      $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          customer: { update: customerUpdate },
          user: { update: userUpdate },
          session: { deleteMany: sessionDeleteMany },
          consent: { create: consentCreate },
        }),
      ),
    };

    await anonymizeCustomer(db as never, "c1abcdefghij");

    expect(customerUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "c1abcdefghij" },
        data: expect.objectContaining({
          firstName: null,
          lastName: null,
          phone: "anon-c1abcdefghij",
          anonymizedAt: expect.any(Date),
          deletedAt: expect.any(Date),
        }),
      }),
    );
    expect(userUpdate).toHaveBeenCalled();
    expect(sessionDeleteMany).toHaveBeenCalledWith({ where: { userId: "u1" } });
    expect(consentCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          customerId: "c1abcdefghij",
          type: "MARKETING",
          granted: false,
        }),
      }),
    );
  });
});
