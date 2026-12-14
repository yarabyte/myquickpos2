import { describe, expect, it } from "vitest";
import { hourInDouala } from "@/server/domain/douala-hour";

describe("hourInDouala", () => {
  it("convertit un instant UTC vers l’heure de Douala", () => {
    expect(hourInDouala(new Date("2026-12-13T20:55:23.777Z"))).toBe(21);
    expect(hourInDouala(new Date("2026-12-13T23:10:00.000Z"))).toBe(0);
    expect(hourInDouala(new Date("2026-12-14T04:00:00.000Z"))).toBe(5);
  });
});
