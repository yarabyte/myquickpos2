import { afterEach, describe, expect, it, vi } from "vitest";
import { clearStatsCache, withStatsCache } from "@/server/services/stats-cache";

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
});
