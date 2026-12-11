import { describe, expect, it } from "vitest";
import {
  filterSegment,
  matchesSegment,
  type SegmentCustomer,
} from "@/server/domain/campaign-segment";

const base: SegmentCustomer = {
  id: "c1",
  tags: ["vip", "buffet"],
  birthDay: 15,
  birthMonth: 3,
  lastActivityAt: new Date("2027-01-01T00:00:00.000Z"),
  hasMarketingConsent: true,
  anonymizedAt: null,
};

describe("campaign-segment", () => {
  it("exclut toujours sans consentement marketing", () => {
    expect(
      matchesSegment(
        { ...base, hasMarketingConsent: false },
        { tags: ["vip"] },
      ),
    ).toBe(false);
  });

  it("exclut anonymisé", () => {
    expect(matchesSegment({ ...base, anonymizedAt: new Date() }, {})).toBe(
      false,
    );
  });

  it("filtre par tags (AND)", () => {
    expect(matchesSegment(base, { tags: ["vip", "buffet"] })).toBe(true);
    expect(matchesSegment(base, { tags: ["vip", "autre"] })).toBe(false);
  });

  it("filtre inactifs depuis N jours", () => {
    const now = new Date("2027-02-01T00:00:00.000Z");
    expect(matchesSegment(base, { inactiveDays: 20, now })).toBe(true);
    expect(matchesSegment(base, { inactiveDays: 40, now })).toBe(false);
  });

  it("filtre anniversaires du mois", () => {
    expect(matchesSegment(base, { birthdayMonth: 3 })).toBe(true);
    expect(matchesSegment(base, { birthdayMonth: 4 })).toBe(false);
  });

  it("filterSegment applique toutes les règles", () => {
    const list = filterSegment(
      [
        base,
        { ...base, id: "c2", hasMarketingConsent: false },
        { ...base, id: "c3", tags: ["autre"] },
      ],
      { tags: ["vip"] },
    );
    expect(list.map((c) => c.id)).toEqual(["c1"]);
  });
});
