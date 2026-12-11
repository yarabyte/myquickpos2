import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getEnv, resetEnvCache } from "@/lib/env";
import {
  OtpRateLimitError,
  requestOtp,
  verifyOtp,
} from "@/server/services/otp";
import { StubWhatsAppSender } from "@/server/services/whatsapp";
import { getTestDatabase, type TestDatabase } from "../helpers/db";
import { validEnvFixture } from "../helpers/env";

describe("OTP sécurité", () => {
  let db: TestDatabase;
  let sender: StubWhatsAppSender;

  beforeAll(async () => {
    for (const [k, v] of Object.entries(validEnvFixture())) {
      process.env[k] = v;
    }
    resetEnvCache();
    getEnv();
    db = await getTestDatabase();
    sender = new StubWhatsAppSender(db.prisma);
  }, 180_000);

  afterAll(async () => {
    await db.stop();
  });

  beforeEach(async () => {
    await db.prisma.outboundMessage.deleteMany();
    await db.prisma.otpChallenge.deleteMany();
    await db.prisma.user.deleteMany();
  });

  it("répond de façon identique numéro connu / inconnu", async () => {
    await db.prisma.user.create({
      data: {
        phone: "+237690000001",
        firstName: "Ada",
        lastName: "Admin",
        role: "ADMIN",
        name: "Ada Admin",
      },
    });

    const known = await requestOtp(db.prisma, sender, {
      phone: "+237690000001",
      purpose: "STAFF_LOGIN",
      ip: "1.1.1.1",
      staffMustExist: true,
    });
    const unknown = await requestOtp(db.prisma, sender, {
      phone: "+237690000099",
      purpose: "STAFF_LOGIN",
      ip: "1.1.1.2",
      staffMustExist: true,
    });

    expect(known).toEqual(unknown);
    const sent = await db.prisma.outboundMessage.findMany({
      select: { to: true },
    });
    expect(sent).toEqual([{ to: "+237690000001" }]);
  });

  it("n’envoie pas d’OTP au staff inactif", async () => {
    await db.prisma.user.create({
      data: {
        phone: "+237690000088",
        firstName: "Off",
        lastName: "Line",
        role: "CASHIER",
        name: "Off Line",
        isActive: false,
      },
    });
    await requestOtp(db.prisma, sender, {
      phone: "+237690000088",
      purpose: "STAFF_LOGIN",
      ip: "3.3.3.3",
      staffMustExist: true,
    });
    expect(await db.prisma.outboundMessage.count()).toBe(0);
  });

  it("refuse la 6e demande OTP (rate limit)", async () => {
    const phone = "+237690000010";
    await db.prisma.user.create({
      data: {
        phone,
        firstName: "Bob",
        lastName: "Boss",
        role: "MANAGER",
        name: "Bob Boss",
      },
    });

    for (let i = 0; i < 5; i += 1) {
      await db.prisma.otpChallenge.create({
        data: {
          phone,
          codeHash: `hash-${i}`,
          purpose: "STAFF_LOGIN",
          expiresAt: new Date(Date.now() + 60_000),
          ip: "9.9.9.9",
          createdAt: new Date(Date.now() - i * 1000),
        },
      });
    }

    await expect(
      requestOtp(db.prisma, sender, {
        phone,
        purpose: "STAFF_LOGIN",
        ip: "9.9.9.9",
        staffMustExist: true,
      }),
    ).rejects.toBeInstanceOf(OtpRateLimitError);
  });

  it("vérifie un OTP valide puis refuse la réutilisation", async () => {
    const phone = "+237690000020";
    await db.prisma.user.create({
      data: {
        phone,
        firstName: "Cara",
        lastName: "Cash",
        role: "CASHIER",
        name: "Cara Cash",
      },
    });

    // Force-known code via direct insert after hashing through request + outbox parse is hard;
    // use request then read stub body.
    await requestOtp(db.prisma, sender, {
      phone,
      purpose: "STAFF_LOGIN",
      ip: "2.2.2.2",
      staffMustExist: true,
    });
    const msg = await db.prisma.outboundMessage.findFirst({
      orderBy: { createdAt: "desc" },
    });
    const code = msg?.body.match(/(\d{6})/)?.[1];
    expect(code).toBeTruthy();
    if (!code) {
      throw new Error("OTP manquant dans la file WhatsApp");
    }

    const ok = await verifyOtp(db.prisma, {
      phone,
      code,
      purpose: "STAFF_LOGIN",
    });
    expect(ok).toEqual({ ok: true });

    const again = await verifyOtp(db.prisma, {
      phone,
      code,
      purpose: "STAFF_LOGIN",
    });
    expect(again.ok).toBe(false);
  });
});
