import { getEnv } from "@/lib/env";

function isAllowedOrigin(candidate: string): boolean {
  try {
    const appOrigin = new URL(getEnv().APP_URL).origin;
    const url = new URL(candidate);
    if (url.origin === appOrigin) return true;
    // Dev: accepter localhost et l’hôte LAN pour tester téléphone / tablette.
    if (process.env.NODE_ENV === "development") {
      const host = url.hostname;
      if (host === "localhost" || host === "127.0.0.1") return true;
      const lan = process.env.DEV_LAN_HOST?.trim();
      if (lan && host === lan) return true;
    }
    return false;
  } catch {
    return false;
  }
}

/** Reject mutating API calls that do not originate from this app. */
export function assertSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) {
    // Same-origin navigations / some clients omit Origin; require Referer fallback.
    const referer = request.headers.get("referer");
    if (!referer) return false;
    return isAllowedOrigin(referer);
  }
  return isAllowedOrigin(origin);
}

export function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return request.headers.get("x-real-ip") ?? "unknown";
}
