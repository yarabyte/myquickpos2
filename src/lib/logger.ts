import pino from "pino";

/** Partial phone for logs (anti-PII). Exported for unit tests. */
export function redactPhone(value: unknown): string {
  if (typeof value !== "string" || value.length < 4) {
    return "[redacted]";
  }
  return `${value.slice(0, 4)}…${value.slice(-2)}`;
}

export function censorLogValue(value: unknown, path: string[]): string {
  const key = path[path.length - 1];
  if (key === "phone" || key === "phoneNumber") {
    return redactPhone(value);
  }
  return "[redacted]";
}

export const logger = pino({
  level: process.env.LOG_LEVEL ?? "info",
  redact: {
    paths: [
      "otp",
      "pin",
      "token",
      "cookie",
      "authorization",
      "headers.authorization",
      "headers.cookie",
      "req.headers.authorization",
      "req.headers.cookie",
      "*.otp",
      "*.pin",
      "*.token",
      "*.cookie",
      "phone",
      "*.phone",
      "phoneNumber",
      "*.phoneNumber",
    ],
    censor: censorLogValue,
  },
});
