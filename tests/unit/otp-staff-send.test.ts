import { beforeEach, describe, expect, it, vi } from "vitest";

const enqueue = vi.fn(async () => undefined);
const findFirst = vi.fn();
const count = vi.fn(async () => 0);
const create = vi.fn(async () => ({ id: "c1" }));

vi.mock("@/lib/env", () => ({
  getEnv: () => ({ OTP_PEPPER: "x".repeat(32) }),
}));

import { requestOtp } from "@/server/services/otp";

describe("OTP staff — pas d’envoi si numéro inconnu / inactif", () => {
  const db = {
    otpChallenge: { count, findFirst: vi.fn(async () => null), create },
    user: { findFirst },
  };

  const sender = { enqueue };

  beforeEach(() => {
    enqueue.mockClear();
    findFirst.mockReset();
    count.mockClear();
    create.mockClear();
  });

  it("n’envoie pas si le staff n’existe pas", async () => {
    findFirst.mockResolvedValue(null);
    const result = await requestOtp(db as never, sender as never, {
      phone: "+237695606068",
      purpose: "STAFF_LOGIN",
      ip: "1.2.3.4",
      staffMustExist: true,
    });
    expect(result).toEqual({ ok: true, retryAfterSeconds: 60 });
    expect(create).toHaveBeenCalled();
    expect(enqueue).not.toHaveBeenCalled();
  });

  it("n’envoie pas si le numéro est invalide", async () => {
    const result = await requestOtp(db as never, sender as never, {
      phone: "123",
      purpose: "STAFF_LOGIN",
      ip: "1.2.3.4",
      staffMustExist: true,
    });
    expect(result).toEqual({ ok: true, retryAfterSeconds: 60 });
    expect(create).not.toHaveBeenCalled();
    expect(enqueue).not.toHaveBeenCalled();
  });

  it("envoie seulement si le staff actif existe", async () => {
    findFirst.mockResolvedValue({ id: "u1" });
    const result = await requestOtp(db as never, sender as never, {
      phone: "+237695606060",
      purpose: "STAFF_LOGIN",
      ip: "1.2.3.4",
      staffMustExist: true,
    });
    expect(result.ok).toBe(true);
    expect(enqueue).toHaveBeenCalledTimes(1);
    expect(enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        phone: "+237695606060",
        templateKey: "otp",
      }),
    );
  });
});
