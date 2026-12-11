/**
 * Pure helpers for campaign audience rules.
 * Marketing consent is ALWAYS required — never include without it.
 */

export type SegmentCustomer = {
  id: string;
  tags: readonly string[];
  birthDay: number | null;
  birthMonth: number | null;
  /** Last ticket/order activity, or null if never. */
  lastActivityAt: Date | null;
  hasMarketingConsent: boolean;
  anonymizedAt: Date | null;
};

export type SegmentFilter = {
  /** Required tags (AND). Empty = no tag filter. */
  tags?: readonly string[];
  /** Inactive for at least N days (no activity). */
  inactiveDays?: number;
  /** Birthdays in this calendar month (1–12). */
  birthdayMonth?: number;
  now?: Date;
};

export function matchesSegment(
  customer: SegmentCustomer,
  filter: SegmentFilter,
): boolean {
  if (customer.anonymizedAt) {
    return false;
  }
  // Hard rule: marketing opt-in required
  if (!customer.hasMarketingConsent) {
    return false;
  }

  const tags = filter.tags ?? [];
  if (tags.length > 0) {
    const set = new Set(customer.tags);
    for (const t of tags) {
      if (!set.has(t)) {
        return false;
      }
    }
  }

  if (filter.inactiveDays !== undefined) {
    if (!Number.isInteger(filter.inactiveDays) || filter.inactiveDays < 1) {
      throw new Error("INVALID_INACTIVE_DAYS");
    }
    const now = filter.now ?? new Date();
    const cutoff = now.getTime() - filter.inactiveDays * 86_400_000;
    if (customer.lastActivityAt && customer.lastActivityAt.getTime() > cutoff) {
      return false;
    }
  }

  if (filter.birthdayMonth !== undefined) {
    if (
      !Number.isInteger(filter.birthdayMonth) ||
      filter.birthdayMonth < 1 ||
      filter.birthdayMonth > 12
    ) {
      throw new Error("INVALID_BIRTHDAY_MONTH");
    }
    if (customer.birthMonth !== filter.birthdayMonth) {
      return false;
    }
  }

  return true;
}

export function filterSegment(
  customers: readonly SegmentCustomer[],
  filter: SegmentFilter,
): SegmentCustomer[] {
  return customers.filter((c) => matchesSegment(c, filter));
}
