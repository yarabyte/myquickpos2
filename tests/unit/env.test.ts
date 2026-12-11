import { afterEach, describe, expect, it } from "vitest";
import { getEnv, parseEnv, resetEnvCache } from "@/lib/env";
import { validEnvFixture } from "../helpers/env";

describe("parseEnv", () => {
  afterEach(() => {
    resetEnvCache();
  });

  it("accepte un jeu de variables valide", () => {
    const env = parseEnv(validEnvFixture());
    expect(env.APP_URL).toBe("http://localhost:3000");
    expect(env.DATABASE_URL).toContain("postgresql://");
  });

  it("échoue si une variable requise manque", () => {
    const source = validEnvFixture();
    delete source.DATABASE_URL;
    expect(() => parseEnv(source)).toThrow(/DATABASE_URL/);
  });

  it("échoue si AUTH_SECRET est trop court", () => {
    expect(() =>
      parseEnv(validEnvFixture({ AUTH_SECRET: "trop-court" })),
    ).toThrow(/AUTH_SECRET/);
  });

  it("échoue si APP_URL n'est pas une URL", () => {
    expect(() => parseEnv(validEnvFixture({ APP_URL: "pas-une-url" }))).toThrow(
      /APP_URL/,
    );
  });

  it("ignore les clés inconnues de process.env", () => {
    const env = parseEnv({
      ...validEnvFixture(),
      UNKNOWN_FIELD: "nope",
    });
    expect(env.APP_URL).toBe("http://localhost:3000");
    expect((env as Record<string, unknown>).UNKNOWN_FIELD).toBeUndefined();
  });

  it("getEnv lit process.env et met en cache", () => {
    const fixture = validEnvFixture();
    process.env.DATABASE_URL = fixture.DATABASE_URL;
    process.env.AUTH_SECRET = fixture.AUTH_SECRET;
    process.env.OTP_PEPPER = fixture.OTP_PEPPER;
    process.env.WASENDER_PERSONAL_ACCESS_TOKEN =
      fixture.WASENDER_PERSONAL_ACCESS_TOKEN;
    process.env.WASENDER_API_KEY = fixture.WASENDER_API_KEY;
    process.env.WASENDER_WEBHOOK_SECRET = fixture.WASENDER_WEBHOOK_SECRET;
    process.env.APP_URL = fixture.APP_URL;
    process.env.S3_ENDPOINT = fixture.S3_ENDPOINT;
    process.env.S3_REGION = fixture.S3_REGION;
    process.env.S3_BUCKET = fixture.S3_BUCKET;
    process.env.S3_ACCESS_KEY_ID = fixture.S3_ACCESS_KEY_ID;
    process.env.S3_SECRET_ACCESS_KEY = fixture.S3_SECRET_ACCESS_KEY;
    resetEnvCache();
    const first = getEnv();
    const second = getEnv();
    expect(first.APP_URL).toBe("http://localhost:3000");
    expect(second).toBe(first);
  });
});
