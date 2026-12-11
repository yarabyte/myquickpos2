import { describe, expect, it } from "vitest";
import {
  campaignWindowHours,
  estimateCampaignDuration,
} from "@/server/domain/campaign-estimate";

describe("campaignWindowHours", () => {
  it("calcule 8h→20h = 12 h", () => {
    expect(campaignWindowHours(8, 20)).toBe(12);
  });

  it("gère une fenêtre qui chevauche minuit", () => {
    expect(campaignWindowHours(22, 6)).toBe(8);
  });
});

describe("estimateCampaignDuration", () => {
  it("estime 0 destinataire", () => {
    expect(
      estimateCampaignDuration({
        recipientCount: 0,
        ratePerMinute: 20,
        dailyCap: 2000,
        windowHoursPerDay: 12,
      }),
    ).toEqual({ continuousMinutes: 0, estimatedDays: 0, maxPerDay: 0 });
  });

  it("respecte le plafond quotidien et le débit", () => {
    const est = estimateCampaignDuration({
      recipientCount: 5000,
      ratePerMinute: 20,
      dailyCap: 2000,
      windowHoursPerDay: 12,
    });
    // 20/min × 12h × 60 = 14400, capped by dailyCap 2000
    expect(est.maxPerDay).toBe(2000);
    expect(est.estimatedDays).toBe(3);
    expect(est.continuousMinutes).toBeGreaterThan(0);
  });

  it("borne le max/jour par la fenêtre horaire", () => {
    const est = estimateCampaignDuration({
      recipientCount: 100,
      ratePerMinute: 20,
      dailyCap: 10_000,
      windowHoursPerDay: 1,
    });
    expect(est.maxPerDay).toBe(20 * 60); // 1200
  });
});
