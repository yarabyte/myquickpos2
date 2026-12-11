import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { DEVICE_COOKIE, resolveDeviceByToken } from "@/server/services/devices";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Local-only helper: sets mq_device cookie then redirects.
 * Disabled outside development.
 */
export async function GET(request: Request): Promise<NextResponse> {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  }

  const url = new URL(request.url);
  const token = url.searchParams.get("token");
  const next = url.searchParams.get("next") ?? "/login";

  if (!token || token.length < 16) {
    return NextResponse.json({ error: "TOKEN_REQUIRED" }, { status: 400 });
  }

  const device = await resolveDeviceByToken(prisma, token);
  if (!device) {
    return NextResponse.json(
      {
        error: "UNKNOWN_TOKEN",
        hint: "Relance pnpm db:seed et utilise la nouvelle URL.",
      },
      { status: 400 },
    );
  }

  const safeNext =
    next.startsWith("/") && !next.startsWith("//") ? next : "/login";

  // Preserve the exact browser host (127.0.0.1 vs localhost) so the cookie matches.
  const host =
    request.headers.get("x-forwarded-host") ??
    request.headers.get("host") ??
    url.host;
  const proto =
    request.headers.get("x-forwarded-proto") ??
    (url.protocol === "https:" ? "https" : "http");
  const target = `${proto}://${host}${safeNext}`;

  const response = NextResponse.redirect(target, 303);
  response.cookies.set(DEVICE_COOKIE, token, {
    httpOnly: true,
    secure: false,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  return response;
}
