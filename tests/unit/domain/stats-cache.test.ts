import { afterEach, describe, expect, it, vi } from "vitest";
import {
  clearStatsCache,
  invalidateStatsCache,
  withStatsCache,
} from "@/server/services/stats-cache";

describe("stats-cache", () => {
  afterEach(() => {
    clearStatsCache();
    vi.useRealTimers();
  });

  it("ne rappelle pas le loader avant expiration", async () => {
    vi.useFakeTimers();
    const loader = vi.fn().mockResolvedValue(42);
    await expect(withStatsCache("k", loader, 60_000)).resolves.toBe(42);
    await expect(withStatsCache("k", loader, 60_000)).resolves.toBe(42);
    expect(loader).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(61_000);
    await expect(withStatsCache("k", loader, 60_000)).resolves.toBe(42);
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it("recalcule tout de suite après invalidation", async () => {
    const loader = vi.fn().mockResolvedValue(7);
    await expect(withStatsCache("live", loader, 60_000)).resolves.toBe(7);
    invalidateStatsCache();
    await expect(withStatsCache("live", loader, 60_000)).resolves.toBe(7);
    expect(loader).toHaveBeenCalledTimes(2);
  });
});
