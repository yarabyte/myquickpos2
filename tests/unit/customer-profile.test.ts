import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({
  getEnv: () => ({
    OTP_PEPPER: "x".repeat(32),
    AUTH_SECRET: "y".repeat(32),
    APP_URL: "http://localhost:3000",
  }),
}));

import { updateCustomerSelfProfile } from "@/server/services/customers";

describe("updateCustomerSelfProfile", () => {
  it("refuse un client introuvable", async () => {
    const db = {
      customer: { findFirst: vi.fn(async () => null) },
      $transaction: vi.fn(),
    };
    await expect(
      updateCustomerSelfProfile(db as never, {
        customerId: "c1",
        firstName: "A",
        lastName: "B",
      }),
    ).rejects.toThrow("NOT_FOUND");
  });

  it("met à jour le profil et l'utilisateur lié", async () => {
    const customerUpdate = vi.fn(async () => ({
      id: "c1",
      firstName: "Ada",
      lastName: "Lovelace",
      birthDay: 10,
      birthMonth: 12,
    }));
    const userUpdate = vi.fn(async () => ({}));
    const db = {
      customer: {
        findFirst: vi.fn(async () => ({
          id: "c1",
          userId: "u1",
          birthDay: null,
          birthMonth: null,
          anonymizedAt: null,
          deletedAt: null,
        })),
      },
      $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          customer: { update: customerUpdate },
          user: { update: userUpdate },
        }),
      ),
    };

    const updated = await updateCustomerSelfProfile(db as never, {
      customerId: "c1",
      firstName: "Ada",
      lastName: "Lovelace",
      birthDay: 10,
      birthMonth: 12,
    });

    expect(updated.firstName).toBe("Ada");
    expect(customerUpdate).toHaveBeenCalled();
    expect(userUpdate).toHaveBeenCalledWith({
      where: { id: "u1" },
      data: {
        firstName: "Ada",
        lastName: "Lovelace",
        name: "Ada Lovelace",
      },
    });
  });
});
