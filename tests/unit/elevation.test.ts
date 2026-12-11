import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ELEVATION_TTL_MS,
  assertElevationValid,
  createElevationClaims,
} from "@/server/domain/elevation";

describe("jeton d'élévation", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-09T12:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("accepte un jeton frais pour la bonne action et montant", () => {
    const claims = createElevationClaims({
      action: "discount.apply",
      entityId: "order-1",
      amount: 500,
    });
    expect(() =>
      assertElevationValid(claims, {
        action: "discount.apply",
        entityId: "order-1",
        amount: 500,
        now: new Date(),
      }),
    ).not.toThrow();
  });

  it("refuse un jeton expiré", () => {
    const claims = createElevationClaims({
      action: "discount.apply",
      entityId: "order-1",
      amount: 500,
    });
    vi.advanceTimersByTime(ELEVATION_TTL_MS + 1);
    expect(() =>
      assertElevationValid(claims, {
        action: "discount.apply",
        entityId: "order-1",
        amount: 500,
        now: new Date(),
      }),
    ).toThrow(/expir/i);
  });

  it("refuse un jeton déjà utilisé", () => {
    const claims = createElevationClaims({
      action: "discount.apply",
      entityId: "order-1",
      amount: 500,
    });
    expect(() =>
      assertElevationValid(
        { ...claims, usedAt: new Date() },
        {
          action: "discount.apply",
          entityId: "order-1",
          amount: 500,
          now: new Date(),
        },
      ),
    ).toThrow(/utilis/i);
  });

  it("refuse une mauvaise action", () => {
    const claims = createElevationClaims({
      action: "discount.apply",
      entityId: "order-1",
      amount: 500,
    });
    expect(() =>
      assertElevationValid(claims, {
        action: "order.voidLine",
        entityId: "order-1",
        amount: 500,
        now: new Date(),
      }),
    ).toThrow(/action/i);
  });

  it("refuse un mauvais montant", () => {
    const claims = createElevationClaims({
      action: "discount.apply",
      entityId: "order-1",
      amount: 500,
    });
    expect(() =>
      assertElevationValid(claims, {
        action: "discount.apply",
        entityId: "order-1",
        amount: 999,
        now: new Date(),
      }),
    ).toThrow(/montant/i);
  });

  it("refuse une mauvaise entité", () => {
    const claims = createElevationClaims({
      action: "discount.apply",
      entityId: "order-1",
      amount: 500,
    });
    expect(() =>
      assertElevationValid(claims, {
        action: "discount.apply",
        entityId: "order-2",
        amount: 500,
        now: new Date(),
      }),
    ).toThrow(/entité/i);
  });
});
