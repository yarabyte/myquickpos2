import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { phoneNumber } from "better-auth/plugins";
import { headers } from "next/headers";
import { prisma } from "@/lib/db";
import { requestOtp, verifyOtp } from "@/server/services/otp";
import { StubWhatsAppSender } from "@/server/services/whatsapp";

const sender = new StubWhatsAppSender(prisma);

async function clientIpFromHeaders(): Promise<string> {
  try {
    const h = await headers();
    const forwarded = h.get("x-forwarded-for");
    if (forwarded) {
      const first = forwarded.split(",")[0]?.trim();
      if (first) return first;
    }
    return h.get("x-real-ip") ?? "unknown";
  } catch {
    // Outside a request context (scripts / worker) — isolate bucket.
    return "no-request-context";
  }
}

export const auth = betterAuth({
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  secret: process.env.AUTH_SECRET,
  baseURL: process.env.APP_URL,
  emailAndPassword: {
    enabled: false,
  },
  user: {
    additionalFields: {
      phone: { type: "string", required: true },
      firstName: { type: "string", required: true },
      lastName: { type: "string", required: true },
      role: { type: "string", required: true },
      pinHash: { type: "string", required: false },
      isActive: { type: "boolean", required: false, defaultValue: true },
      failedPinCount: { type: "number", required: false, defaultValue: 0 },
      lockedUntil: { type: "date", required: false },
      deletedAt: { type: "date", required: false },
    },
  },
  session: {
    expiresIn: 60 * 60 * 12,
    updateAge: 60 * 60,
  },
  advanced: {
    useSecureCookies: process.env.NODE_ENV === "production",
    defaultCookieAttributes: {
      sameSite: "lax",
      httpOnly: true,
    },
  },
  plugins: [
    phoneNumber({
      otpLength: 6,
      expiresIn: 300,
      sendOTP: async ({ phoneNumber: phone }) => {
        await requestOtp(prisma, sender, {
          phone,
          purpose: "STAFF_LOGIN",
          ip: await clientIpFromHeaders(),
          staffMustExist: true,
        });
      },
      verifyOTP: async ({ phoneNumber: phone, code }) => {
        const result = await verifyOtp(prisma, {
          phone,
          code,
          purpose: "STAFF_LOGIN",
        });
        return result.ok;
      },
    }),
  ],
});

export type Session = typeof auth.$Infer.Session;
