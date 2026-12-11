const SECRET_32 = "a".repeat(32);

/** Minimal valid env for unit tests that call parseEnv. */
export function validEnvFixture(
  overrides: Record<string, string> = {},
): Record<string, string> {
  return {
    NODE_ENV: "test",
    DATABASE_URL: "postgresql://user:pass@localhost:5432/myquickpos_test",
    AUTH_SECRET: SECRET_32,
    OTP_PEPPER: SECRET_32,
    WASENDER_PERSONAL_ACCESS_TOKEN: "wasender-pat-test",
    WASENDER_API_KEY: "wasender-test-key",
    WASENDER_WEBHOOK_SECRET: "wasender-webhook-secret",
    APP_URL: "http://localhost:3000",
    S3_ENDPOINT: "http://localhost:9000",
    S3_REGION: "us-east-1",
    S3_BUCKET: "myquickpos-backups",
    S3_ACCESS_KEY_ID: "test-access-key",
    S3_SECRET_ACCESS_KEY: "test-secret-key",
    ...overrides,
  };
}
