import { cookies } from "next/headers";
import type { AppDeviceKind } from "@/lib/device-kind";
import { prisma } from "@/lib/db";
import { DEVICE_COOKIE, resolveDeviceByToken } from "@/server/services/devices";

export async function requireDeviceFromCookie(): Promise<{
  id: string;
  name: string;
  kind: AppDeviceKind;
  stationCode: string;
}> {
  const jar = await cookies();
  const token = jar.get(DEVICE_COOKIE)?.value;
  if (!token) {
    throw new Error("UNAUTHORIZED_DEVICE");
  }
  const device = await resolveDeviceByToken(prisma, token);
  if (!device) {
    throw new Error("UNAUTHORIZED_DEVICE");
  }
  const full = await prisma.device.findUniqueOrThrow({
    where: { id: device.id },
  });
  return {
    id: full.id,
    name: full.name,
    kind: full.kind,
    stationCode: full.stationCode,
  };
}
