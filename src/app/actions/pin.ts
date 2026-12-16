"use server";

import { z } from "zod";
import { prisma } from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";
import {
  createSessionForUser,
  getDeviceIdFromCookies,
  getRequestIp,
} from "@/lib/session";
import { verifyPinOnDevice } from "@/server/services/pin";

export async function verifyPinAction(raw: unknown) {
  const parsed = z
    .object({ pin: z.string().regex(/^\d{4}$/) })
    .strict()
    .safeParse(raw);
  if (!parsed.success) {
    return { ok: false as const, reason: "FORMAT" as const };
  }

  const deviceId = await getDeviceIdFromCookies();
  if (!deviceId) {
    return { ok: false as const, reason: "DEVICE" as const };
  }

  const ip = (await getRequestIp()) ?? "unknown";
  try {
    await rateLimit(`pin:device:${deviceId}`, 30, 60);
    await rateLimit(`pin:ip:${ip}`, 60, 60);
  } catch {
    return { ok: false as const, reason: "RATE_LIMIT" as const };
  }

  const result = await verifyPinOnDevice(prisma, {
    deviceId,
    pin: parsed.data.pin,
    ip,
  });

  if (!result.ok) return result;

  await createSessionForUser(result.user.id);

  if (result.user.role === "MANAGER" || result.user.role === "ADMIN") {
    const { refreshEphemeralManagerPin } =
      await import("@/server/services/offline-bootstrap");
    await refreshEphemeralManagerPin(prisma, deviceId, parsed.data.pin);
  }

  return {
    ok: true as const,
    role: result.user.role,
    firstName: result.user.firstName,
    userId: result.user.id,
    deviceId,
  };
}
