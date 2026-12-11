/**
 * Estimate campaign send duration given queue rate and jitter.
 * Jitter average ≈ (3+8)/2 = 5.5s between messages after each send.
 */
const AVG_JITTER_MS = 5_500;

export type CampaignEstimateInput = {
  recipientCount: number;
  ratePerMinute: number;
  dailyCap: number;
  /** Campaign window length in hours per day (e.g. 8–20 → 12). */
  windowHoursPerDay: number;
};

export type CampaignEstimate = {
  /** Wall-clock minutes ignoring daily cap / window (continuous drain). */
  continuousMinutes: number;
  /** Calendar days needed considering dailyCap and campaign window. */
  estimatedDays: number;
  /** Max messages sendable per calendar day under rate + window + dailyCap. */
  maxPerDay: number;
};

export function estimateCampaignDuration(
  input: CampaignEstimateInput,
): CampaignEstimate {
  const n = Math.max(0, Math.floor(input.recipientCount));
  const rate = Math.max(1, Math.floor(input.ratePerMinute));
  const dailyCap = Math.max(1, Math.floor(input.dailyCap));
  const windowHours = Math.min(24, Math.max(0.1, input.windowHoursPerDay));

  if (n === 0) {
    return { continuousMinutes: 0, estimatedDays: 0, maxPerDay: 0 };
  }

  const byRateInWindow = Math.floor(rate * windowHours * 60);
  const maxPerDay = Math.min(dailyCap, byRateInWindow);

  // Continuous: rate-limited minutes + average jitter between messages
  const rateMinutes = Math.ceil(n / rate);
  const jitterMinutes = Math.ceil(((n - 1) * AVG_JITTER_MS) / 60_000);
  const continuousMinutes = rateMinutes + Math.max(0, jitterMinutes);

  const estimatedDays = Math.ceil(n / maxPerDay);

  return { continuousMinutes, estimatedDays, maxPerDay };
}

/** Hours in [start, end) allowing overnight windows (end may be ≤ start). */
export function campaignWindowHours(
  startHour: number,
  endHour: number,
): number {
  if (
    !Number.isInteger(startHour) ||
    !Number.isInteger(endHour) ||
    startHour < 0 ||
    startHour > 23 ||
    endHour < 0 ||
    endHour > 24
  ) {
    throw new Error("INVALID_CAMPAIGN_WINDOW");
  }
  if (endHour === startHour) {
    return 24;
  }
  if (endHour > startHour) {
    return endHour - startHour;
  }
  return 24 - startHour + endHour;
}
