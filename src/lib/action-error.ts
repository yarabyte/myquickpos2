import { Prisma } from "@prisma/client";

const STAFF_ACTION_REASONS = [
  "BAD_REQUEST",
  "UNAUTHORIZED",
  "FORBIDDEN",
  "INVALID_PHONE",
  "PHONE_TAKEN",
  "INVALID_PIN",
  "FORBIDDEN_ROLE",
  "NOT_FOUND",
  "LAST_ADMIN",
  "CANNOT_DISABLE_SELF",
  "CANNOT_DELETE_SELF",
] as const;

export type StaffActionReason = (typeof STAFF_ACTION_REASONS)[number];

function isStaffActionReason(value: string): value is StaffActionReason {
  return (STAFF_ACTION_REASONS as readonly string[]).includes(value);
}

/** Stable code safe to return to the browser. Never the raw Prisma message. */
export function publicActionReason(err: unknown): StaffActionReason | null {
  if (
    err instanceof Prisma.PrismaClientKnownRequestError &&
    err.code === "P2002"
  ) {
    return "PHONE_TAKEN";
  }
  if (err instanceof Error && isStaffActionReason(err.message)) {
    return err.message;
  }
  return null;
}

/** Log label without phone, PIN, or Prisma field values. */
export function safeErrorCode(err: unknown): string {
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    return err.code;
  }
  if (err instanceof Error && /^[A-Z0-9_]{1,48}$/.test(err.message)) {
    return err.message;
  }
  return err instanceof Error ? err.name : "unknown";
}
