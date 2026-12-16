import { createHash, timingSafeEqual } from "node:crypto";

/** SHA-256 both sides so the compare stays constant-time even when lengths differ. */
export function tokensEqual(left: string, right: string): boolean {
  const a = createHash("sha256").update(left).digest();
  const b = createHash("sha256").update(right).digest();
  return timingSafeEqual(a, b);
}

export function isLoopback(address: string | undefined): boolean {
  if (!address) return false;
  return (
    address === "127.0.0.1" ||
    address === "::1" ||
    address === "::ffff:127.0.0.1"
  );
}

/** Bearer token, capped so a huge header is never hashed in full. */
export function readBearer(authorization: string | undefined): string | null {
  if (!authorization) return null;
  const match = /^Bearer ([!-~]{1,200})$/.exec(authorization.trim());
  return match?.[1] ?? null;
}
