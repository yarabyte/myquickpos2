import { describe, expect, it } from "vitest";
import {
  CUSTOMER_SESSION_MAX_AGE_SEC,
  STAFF_SESSION_MAX_AGE_SEC,
  sessionExpiresAt,
  sessionMaxAgeSec,
  shouldRefreshCustomerSession,
} from "@/server/domain/session-ttl";

const SIX_MONTHS_SEC = 60 * 60 * 24 * 30 * 6;

describe("durée de session", () => {
  it("garde la session staff à 12 heures", () => {
    expect(STAFF_SESSION_MAX_AGE_SEC).toBe(60 * 60 * 12);
    expect(sessionMaxAgeSec(false)).toBe(STAFF_SESSION_MAX_AGE_SEC);
  });

  it("garde la session client au moins 6 mois", () => {
    expect(CUSTOMER_SESSION_MAX_AGE_SEC).toBeGreaterThanOrEqual(SIX_MONTHS_SEC);
    expect(sessionMaxAgeSec(true)).toBe(CUSTOMER_SESSION_MAX_AGE_SEC);
  });

  it("calcule l’expiration client à au moins 6 mois", () => {
    const now = new Date("2026-12-23T12:00:00.000Z");
    const expires = sessionExpiresAt(true, now);
    expect(expires.getTime() - now.getTime()).toBeGreaterThanOrEqual(
      SIX_MONTHS_SEC * 1000,
    );
  });

  it("rafraîchit la session client seulement après une journée", () => {
    const now = new Date("2026-12-23T12:00:00.000Z");
    const fresh = sessionExpiresAt(true, now);
    expect(shouldRefreshCustomerSession(fresh, now)).toBe(false);
    const dayLater = new Date(now.getTime() + 25 * 60 * 60 * 1000);
    expect(shouldRefreshCustomerSession(fresh, dayLater)).toBe(true);
  });
});
