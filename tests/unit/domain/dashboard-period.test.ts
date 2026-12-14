import { describe, expect, it } from "vitest";
import {
  customPeriodRange,
  inclusiveDayCount,
  presetPeriodRange,
} from "@/server/domain/dashboard-period";

const NOW = new Date("2026-12-14T06:54:00.000Z"); // 07:54 Douala

describe("presetPeriodRange", () => {
  it("aujourd’hui : minuit Douala jusqu’au lendemain", () => {
    expect(presetPeriodRange("today", NOW)).toEqual({
      from: new Date("2026-12-13T23:00:00.000Z"),
      to: new Date("2026-12-14T23:00:00.000Z"),
    });
  });

  it("hier : la journée Douala précédente uniquement", () => {
    expect(presetPeriodRange("yesterday", NOW)).toEqual({
      from: new Date("2026-12-12T23:00:00.000Z"),
      to: new Date("2026-12-13T23:00:00.000Z"),
    });
  });

  it("7 jours : aujourd’hui inclus", () => {
    expect(presetPeriodRange("7d", NOW)).toEqual({
      from: new Date("2026-12-07T23:00:00.000Z"),
      to: new Date("2026-12-14T23:00:00.000Z"),
    });
  });

  it("30 jours : aujourd’hui inclus", () => {
    expect(presetPeriodRange("30d", NOW).from).toEqual(
      new Date("2026-11-14T23:00:00.000Z"),
    );
  });
});

describe("customPeriodRange", () => {
  it("inclut les deux dates choisies", () => {
    expect(
      customPeriodRange({ y: 2026, m: 12, d: 10 }, { y: 2026, m: 12, d: 12 }),
    ).toEqual({
      from: new Date("2026-12-09T23:00:00.000Z"),
      to: new Date("2026-12-12T23:00:00.000Z"),
    });
  });

  it("accepte une seule journée", () => {
    expect(
      customPeriodRange({ y: 2026, m: 12, d: 11 }, { y: 2026, m: 12, d: 11 }),
    ).toEqual({
      from: new Date("2026-12-10T23:00:00.000Z"),
      to: new Date("2026-12-11T23:00:00.000Z"),
    });
  });

  it("réordonne si la fin est avant le début", () => {
    expect(
      customPeriodRange({ y: 2026, m: 12, d: 12 }, { y: 2026, m: 12, d: 10 }),
    ).toEqual(
      customPeriodRange({ y: 2026, m: 12, d: 10 }, { y: 2026, m: 12, d: 12 }),
    );
  });
});

describe("inclusiveDayCount", () => {
  it("compte les jours inclus dans la plage", () => {
    const range = customPeriodRange(
      { y: 2026, m: 12, d: 10 },
      { y: 2026, m: 12, d: 12 },
    );
    expect(inclusiveDayCount(range.from, range.to)).toBe(3);
  });
});
