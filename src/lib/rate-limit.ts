import { RateLimiterPrisma } from "rate-limiter-flexible";
import { prisma } from "@/lib/db";

const limiters = new Map<string, RateLimiterPrisma>();

function getLimiter(
  points: number,
  durationSeconds: number,
): RateLimiterPrisma {
  const cacheKey = `${points}:${durationSeconds}`;
  let limiter = limiters.get(cacheKey);
  if (!limiter) {
    limiter = new RateLimiterPrisma({
      storeClient: prisma,
      tableName: "rateLimiterFlexible",
      points,
      duration: durationSeconds,
      clearExpiredByTimeout: false,
    });
    limiters.set(cacheKey, limiter);
  }
  return limiter;
}

/**
 * PostgreSQL-backed rate limiter (Coolify multi-process safe).
 * Throws Error("RATE_LIMIT") when exceeded.
 */
export async function rateLimit(
  key: string,
  max: number,
  windowSeconds: number,
): Promise<void> {
  const limiter = getLimiter(max, windowSeconds);
  try {
    await limiter.consume(key, 1);
  } catch (error) {
    if (error instanceof Error) {
      throw error;
    }
    throw new Error("RATE_LIMIT");
  }
}

/** Test helper: clear in-process limiter cache. */
export function resetRateLimitersForTests(): void {
  limiters.clear();
}
