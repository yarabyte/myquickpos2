export const DEFAULT_RATE_PER_MINUTE = 20;
export const DEFAULT_DAILY_CAP = 2_000;
export const JITTER_MIN_MS = 3_000;
export const JITTER_MAX_MS = 8_000;

export type TokenBucketState = {
  tokens: number;
  capacity: number;
  /** Tokens refilled per minute. */
  ratePerMinute: number;
  lastRefillAt: number;
  sentToday: number;
  dailyCap: number;
  dayKey: string;
  paused: boolean;
};

export type TokenBucketDecision =
  | { ok: true; state: TokenBucketState; waitMs: number }
  | {
      ok: false;
      reason: "PAUSED" | "DAILY_CAP" | "EMPTY";
      state: TokenBucketState;
      waitMs: number;
    };

export function dayKeyInTimezone(
  now: Date,
  timeZone = "Africa/Douala",
): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function createTokenBucket(input?: {
  ratePerMinute?: number;
  dailyCap?: number;
  now?: Date;
}): TokenBucketState {
  const now = input?.now ?? new Date();
  const ratePerMinute = input?.ratePerMinute ?? DEFAULT_RATE_PER_MINUTE;
  return {
    tokens: ratePerMinute,
    capacity: ratePerMinute,
    ratePerMinute,
    lastRefillAt: now.getTime(),
    sentToday: 0,
    dailyCap: input?.dailyCap ?? DEFAULT_DAILY_CAP,
    dayKey: dayKeyInTimezone(now),
    paused: false,
  };
}

export function refillBucket(
  state: TokenBucketState,
  now: Date = new Date(),
): TokenBucketState {
  const key = dayKeyInTimezone(now);
  let sentToday = state.sentToday;
  let dayKey = state.dayKey;
  if (key !== dayKey) {
    sentToday = 0;
    dayKey = key;
  }

  const elapsedMs = Math.max(0, now.getTime() - state.lastRefillAt);
  const refill = (elapsedMs / 60_000) * state.ratePerMinute;
  const tokens = Math.min(state.capacity, state.tokens + refill);

  return {
    ...state,
    tokens,
    lastRefillAt: now.getTime(),
    sentToday,
    dayKey,
  };
}

/**
 * Try to consume one token. On success, returns updated state and recommended
 * inter-message jitter (ms). Does not mutate input.
 */
export function tryConsume(
  state: TokenBucketState,
  now: Date = new Date(),
  random: () => number = Math.random,
): TokenBucketDecision {
  const refilled = refillBucket(state, now);

  if (refilled.paused) {
    return { ok: false, reason: "PAUSED", state: refilled, waitMs: 60_000 };
  }

  if (refilled.sentToday >= refilled.dailyCap) {
    return { ok: false, reason: "DAILY_CAP", state: refilled, waitMs: 60_000 };
  }

  if (refilled.tokens < 1) {
    const deficit = 1 - refilled.tokens;
    const waitMs = Math.ceil((deficit / refilled.ratePerMinute) * 60_000);
    return { ok: false, reason: "EMPTY", state: refilled, waitMs };
  }

  const next: TokenBucketState = {
    ...refilled,
    tokens: refilled.tokens - 1,
    sentToday: refilled.sentToday + 1,
  };

  return {
    ok: true,
    state: next,
    waitMs: jitterMs(random),
  };
}

export function jitterMs(random: () => number = Math.random): number {
  const span = JITTER_MAX_MS - JITTER_MIN_MS;
  const unit = Math.min(Math.max(random(), 0), 1);
  // Inclusive [MIN, MAX]: map [0,1] → 0..span
  const offset = unit >= 1 ? span : Math.floor(unit * (span + 1));
  return JITTER_MIN_MS + Math.min(offset, span);
}

/** Campaign window in Africa/Douala local hours (inclusive start, exclusive end). */
export function isWithinCampaignHours(
  now: Date,
  startHour = 8,
  endHour = 20,
  timeZone = "Africa/Douala",
): boolean {
  const hourStr = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    hour12: false,
  }).format(now);
  const hour = Number.parseInt(hourStr, 10);
  if (Number.isNaN(hour)) {
    return false;
  }
  return hour >= startHour && hour < endHour;
}
