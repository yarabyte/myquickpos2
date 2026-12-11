import type { PrismaClient } from "@prisma/client";
import { getEnv } from "@/lib/env";
import { openSecret } from "@/lib/secret-box";

export type WasenderCredentials = {
  apiKey: string;
  webhookSecret: string;
  source: "db" | "env";
};

/**
 * Resolve session API key + webhook secret: DB (encrypted) first, then env fallback.
 */
export async function getWasenderCredentials(
  db: PrismaClient,
): Promise<WasenderCredentials | null> {
  const env = getEnv();
  const row = await db.wasenderSession.findUnique({
    where: { id: "default" },
  });
  if (row) {
    try {
      return {
        apiKey: openSecret(row.apiKeyEnc, env.AUTH_SECRET),
        webhookSecret: openSecret(row.webhookSecretEnc, env.AUTH_SECRET),
        source: "db",
      };
    } catch {
      // Fall through to env if decryption fails (rotated AUTH_SECRET).
    }
  }
  if (env.WASENDER_API_KEY && env.WASENDER_WEBHOOK_SECRET) {
    return {
      apiKey: env.WASENDER_API_KEY,
      webhookSecret: env.WASENDER_WEBHOOK_SECRET,
      source: "env",
    };
  }
  return null;
}
