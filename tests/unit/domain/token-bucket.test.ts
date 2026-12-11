import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_RATE_PER_MINUTE,
  createTokenBucket,
  isWithinCampaignHours,
  jitterMs,
  tryConsume,
} from "@/server/domain/token-bucket";

describe("token bucket WhatsApp", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-09T12:00:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("ne dépasse jamais N tokens / minute même sous rafale", () => {
    let state = createTokenBucket({ ratePerMinute: 5, now: new Date() });
    let okCount = 0;
    for (let i = 0; i < 20; i += 1) {
      const decision = tryConsume(state, new Date(), () => 0);
      state = decision.state;
      if (decision.ok) {
        okCount += 1;
      }
    }
    expect(okCount).toBe(5);
  });

  it("recharge progressivement après une minute", () => {
    let state = createTokenBucket({ ratePerMinute: 2, now: new Date() });
    const first = tryConsume(state, new Date(), () => 0);
    expect(first.ok).toBe(true);
    state = first.state;
    const second = tryConsume(state, new Date(), () => 0);
    expect(second.ok).toBe(true);
    state = second.state;
    const empty = tryConsume(state, new Date(), () => 0);
    expect(empty.ok).toBe(false);
    if (empty.ok === false) {
      expect(empty.reason).toBe("EMPTY");
    }

    vi.advanceTimersByTime(60_000);
    const refilled = tryConsume(state, new Date(), () => 0);
    expect(refilled.ok).toBe(true);
  });

  it("respecte le plafond quotidien", () => {
    let state = createTokenBucket({
      ratePerMinute: 100,
      dailyCap: 3,
      now: new Date(),
    });
    for (let i = 0; i < 3; i += 1) {
      const d = tryConsume(state, new Date(), () => 0);
      expect(d.ok).toBe(true);
      state = d.state;
    }
    const blocked = tryConsume(state, new Date(), () => 0);
    expect(blocked.ok).toBe(false);
    if (blocked.ok === false) {
      expect(blocked.reason).toBe("DAILY_CAP");
    }
  });

  it("refuse si la file est en pause", () => {
    const state = {
      ...createTokenBucket({ now: new Date() }),
      paused: true,
    };
    const d = tryConsume(state, new Date(), () => 0);
    expect(d.ok).toBe(false);
    if (d.ok === false) {
      expect(d.reason).toBe("PAUSED");
    }
  });

  it("jitter entre 3 et 8 s", () => {
    expect(jitterMs(() => 0)).toBe(3_000);
    expect(jitterMs(() => 1)).toBe(8_000);
  });

  it("capacité par défaut prudente", () => {
    const state = createTokenBucket();
    expect(state.ratePerMinute).toBe(DEFAULT_RATE_PER_MINUTE);
  });

  it("détecte la plage horaire campagne Africa/Douala", () => {
    // 12:00 UTC = 13:00 Douala (WAT, UTC+1) → dans 8–20
    expect(isWithinCampaignHours(new Date("2026-03-09T12:00:00Z"))).toBe(true);
    // 06:00 UTC = 07:00 Douala → hors plage
    expect(isWithinCampaignHours(new Date("2026-03-09T06:00:00Z"))).toBe(false);
  });
});
