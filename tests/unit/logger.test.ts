import { describe, expect, it } from "vitest";
import { censorLogValue, logger, redactPhone } from "@/lib/logger";

describe("logger", () => {
  it("expose les niveaux pino standard", () => {
    expect(typeof logger.info).toBe("function");
    expect(typeof logger.error).toBe("function");
  });

  it("redacte partiellement un téléphone", () => {
    expect(redactPhone("+237600000000")).toBe("+237…00");
    expect(redactPhone("12")).toBe("[redacted]");
    expect(redactPhone(null)).toBe("[redacted]");
  });

  it("censure otp/pin et téléphone selon le chemin", () => {
    expect(censorLogValue("123456", ["otp"])).toBe("[redacted]");
    expect(censorLogValue("+237600000000", ["user", "phone"])).toBe("+237…00");
  });
});
