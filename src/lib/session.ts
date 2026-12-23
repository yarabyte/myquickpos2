import { createHmac } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { cookies, headers } from "next/headers";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import type { AuthUser } from "@/lib/rbac";
import { Role } from "@/lib/rbac";
import {
  sessionExpiresAt,
  sessionMaxAgeSec,
  shouldRefreshCustomerSession,
} from "@/server/domain/session-ttl";
import { DEVICE_COOKIE, resolveDeviceByToken } from "@/server/services/devices";

/**
 * Better Auth lit le cookie via getSignedCookie (`token.base64hmac`).
 * Un token brut passe le middleware (présence) mais échoue à getSession → retour /login.
 */
function signSessionCookieValue(token: string, secret: string): string {
  const signature = createHmac("sha256", secret).update(token).digest("base64");
  return `${token}.${signature}`;
}

function rawSessionTokenFromCookie(value: string): string {
  const dot = value.lastIndexOf(".");
  if (dot < 1) return value;
  return value.slice(0, dot);
}

async function readRawSessionToken(): Promise<string | null> {
  const ctx = await auth.$context;
  const jar = await cookies();
  const value = jar.get(ctx.authCookies.sessionToken.name)?.value;
  if (!value) return null;
  return rawSessionTokenFromCookie(value);
}

async function writeSessionCookie(
  token: string,
  maxAge: number,
): Promise<void> {
  const ctx = await auth.$context;
  const cookie = ctx.authCookies.sessionToken;
  const jar = await cookies();
  const sameSiteRaw = String(cookie.attributes.sameSite ?? "lax").toLowerCase();
  const sameSite =
    sameSiteRaw === "strict" || sameSiteRaw === "none" ? sameSiteRaw : "lax";
  jar.set(cookie.name, signSessionCookieValue(token, ctx.secret), {
    httpOnly: Boolean(cookie.attributes.httpOnly ?? true),
    secure: Boolean(cookie.attributes.secure),
    sameSite,
    path: cookie.attributes.path ?? "/",
    maxAge,
  });
}

export async function applySessionLifetime(
  db: PrismaClient,
  token: string,
  isCustomer: boolean,
  now: Date = new Date(),
): Promise<Date> {
  const expiresAt = sessionExpiresAt(isCustomer, now);
  await db.session.update({
    where: { token },
    data: { expiresAt },
  });
  return expiresAt;
}

async function extendCustomerSessionIfNeeded(
  token: string,
  options?: { refreshCookie?: boolean },
): Promise<void> {
  const row = await prisma.session.findUnique({
    where: { token },
    select: { expiresAt: true },
  });
  if (!row) return;
  if (shouldRefreshCustomerSession(row.expiresAt)) {
    await applySessionLifetime(prisma, token, true);
  }
  if (options?.refreshCookie) {
    try {
      await writeSessionCookie(token, sessionMaxAgeSec(true));
    } catch {
      /* RSC cannot set cookies */
    }
  }
}

/** Server Action / Route Handler: keep the phone cookie alive for 6 months. */
export async function persistCustomerSession(): Promise<void> {
  const token = await readRawSessionToken();
  if (!token) return;
  await extendCustomerSessionIfNeeded(token, { refreshCookie: true });
}

export async function createSessionForUser(
  userId: string,
  options?: { customer?: boolean },
): Promise<{ token: string }> {
  const ctx = await auth.$context;
  const session = await ctx.internalAdapter.createSession(userId);
  if (!session) {
    throw new Error("FAILED_SESSION");
  }

  const isCustomer = Boolean(options?.customer);
  await applySessionLifetime(prisma, session.token, isCustomer);
  await writeSessionCookie(session.token, sessionMaxAgeSec(isCustomer));

  return { token: session.token };
}

export async function destroySession(): Promise<void> {
  const ctx = await auth.$context;
  const cookieName = ctx.authCookies.sessionToken.name;
  const jar = await cookies();
  const value = jar.get(cookieName)?.value;
  if (value) {
    await ctx.internalAdapter.deleteSession(rawSessionTokenFromCookie(value));
  }
  jar.delete(cookieName);
}

export async function getSessionUser(): Promise<AuthUser | null> {
  const session = await auth.api.getSession({
    headers: await headers(),
  });
  if (!session?.user) {
    return null;
  }

  const user = await prisma.user.findFirst({
    where: { id: session.user.id, deletedAt: null },
  });
  if (!user || !user.isActive) {
    return null;
  }

  if (user.role === "CUSTOMER") {
    const token =
      typeof session.session.token === "string"
        ? session.session.token
        : await readRawSessionToken();
    if (token) {
      await extendCustomerSessionIfNeeded(token);
    }
  }

  return {
    id: user.id,
    role: user.role as (typeof Role)[keyof typeof Role],
    isActive: user.isActive,
  };
}

export async function getRequestIp(): Promise<string | null> {
  const h = await headers();
  const forwarded = h.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0]?.trim() ?? null;
  }
  return h.get("x-real-ip");
}

export async function getDeviceIdFromCookies(): Promise<string | null> {
  const jar = await cookies();
  const token = jar.get(DEVICE_COOKIE)?.value;
  if (!token) return null;
  const device = await resolveDeviceByToken(prisma, token);
  return device?.id ?? null;
}

export async function buildActionContext() {
  const user = await getSessionUser();
  if (!user) return null;
  return {
    user,
    ip: await getRequestIp(),
    deviceId: await getDeviceIdFromCookies(),
  };
}
