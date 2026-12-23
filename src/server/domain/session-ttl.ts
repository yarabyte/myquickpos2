/** Staff POS / admin sessions stay short-lived. */
export const STAFF_SESSION_MAX_AGE_SEC = 60 * 60 * 12;

/**
 * Customer phone sessions: 183 days, strictly above 6 × 30 days.
 * Covers “au moins 6 mois” even across longer calendar months.
 */
export const CUSTOMER_SESSION_MAX_AGE_SEC = 60 * 60 * 24 * 183;

const CUSTOMER_SESSION_REFRESH_AFTER_SEC = 60 * 60 * 24;

export function sessionMaxAgeSec(isCustomer: boolean): number {
  return isCustomer ? CUSTOMER_SESSION_MAX_AGE_SEC : STAFF_SESSION_MAX_AGE_SEC;
}

export function sessionExpiresAt(
  isCustomer: boolean,
  now: Date = new Date(),
): Date {
  return new Date(now.getTime() + sessionMaxAgeSec(isCustomer) * 1000);
}

/** Refresh a customer session at most once a day to avoid write storms. */
export function shouldRefreshCustomerSession(
  expiresAt: Date,
  now: Date = new Date(),
): boolean {
  const refreshBefore =
    now.getTime() +
    (CUSTOMER_SESSION_MAX_AGE_SEC - CUSTOMER_SESSION_REFRESH_AFTER_SEC) * 1000;
  return expiresAt.getTime() < refreshBefore;
}
