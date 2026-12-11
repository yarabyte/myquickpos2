import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  AUTH_SECRET: z.string().min(32, "AUTH_SECRET must be at least 32 characters"),
  OTP_PEPPER: z.string().min(32, "OTP_PEPPER must be at least 32 characters"),
  /**
   * Account-level PAT — only for create/connect/QR from admin.
   * Optional if WASENDER_API_KEY is set (session déjà créée sur Wasender).
   */
  WASENDER_PERSONAL_ACCESS_TOKEN: z.string().optional().default(""),
  /**
   * Session API key — envois + webhook (suffisant si session déjà créée).
   * Optional once WasenderSession exists in DB.
   */
  WASENDER_API_KEY: z.string().optional().default(""),
  /** Webhook secret (env fallback si pas de session DB). */
  WASENDER_WEBHOOK_SECRET: z.string().optional().default(""),
  APP_URL: z.string().url("APP_URL must be a valid URL"),
  S3_ENDPOINT: z.string().min(1, "S3_ENDPOINT is required"),
  S3_REGION: z.string().min(1, "S3_REGION is required"),
  S3_BUCKET: z.string().min(1, "S3_BUCKET is required"),
  S3_ACCESS_KEY_ID: z.string().min(1, "S3_ACCESS_KEY_ID is required"),
  S3_SECRET_ACCESS_KEY: z.string().min(1, "S3_SECRET_ACCESS_KEY is required"),
});
// Note: pas de .strict() ici — process.env contient des clés système.
// .strict() reste obligatoire sur les entrées métier (actions, routes).

export type Env = z.infer<typeof envSchema>;

export function parseEnv(
  source: NodeJS.ProcessEnv | Record<string, string | undefined> = process.env,
): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid environment: ${details}`);
  }
  return result.data;
}

let cached: Env | undefined;

/** Validated env. Crashes on first access if invalid. */
export function getEnv(): Env {
  if (!cached) {
    cached = parseEnv();
  }
  return cached;
}

/** Test-only: clear cached env. */
export function resetEnvCache(): void {
  cached = undefined;
}
