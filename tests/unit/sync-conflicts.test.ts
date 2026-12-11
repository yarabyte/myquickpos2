import { describe, expect, it } from "vitest";
import {
  PRICE_GRACE_MS,
  resolveLinePriceConflict,
  resolveTableConflict,
  type ConflictDecision,
} from "@/offline/conflicts";

describe("résolution de conflits sync", () => {
  it("rejette si la table est déjà encaissée ailleurs", () => {
    const decision = resolveTableConflict({
      localStatus: "OCCUPIED",
      serverStatus: "FREE",
      serverHasPaidOrder: true,
    });
    expect(decision).toEqual<ConflictDecision>({
      outcome: "rejected",
      reason: "TABLE_ALREADY_SETTLED",
    });
  });

  it("accepte un prix snapshot si < 24 h même si le catalogue a changé", () => {
    const now = Date.parse("2026-03-09T12:00:00Z");
    const decision = resolveLinePriceConflict({
      snapshotPrice: 5000,
      catalogPrice: 5500,
      snapshotAt: now - PRICE_GRACE_MS + 60_000,
      now,
      productExists: true,
      productAvailable: true,
    });
    expect(decision).toEqual({ outcome: "applied", usePrice: 5000 });
  });

  it("rejette un prix snapshot trop vieux si le catalogue a changé", () => {
    const now = Date.parse("2026-03-09T12:00:00Z");
    const decision = resolveLinePriceConflict({
      snapshotPrice: 5000,
      catalogPrice: 5500,
      snapshotAt: now - PRICE_GRACE_MS - 1,
      now,
      productExists: true,
      productAvailable: true,
    });
    expect(decision).toEqual({
      outcome: "rejected",
      reason: "PRICE_STALE",
    });
  });

  it("rejette un produit supprimé", () => {
    const decision = resolveLinePriceConflict({
      snapshotPrice: 5000,
      catalogPrice: null,
      snapshotAt: Date.now(),
      now: Date.now(),
      productExists: false,
      productAvailable: false,
    });
    expect(decision).toEqual({
      outcome: "rejected",
      reason: "PRODUCT_REMOVED",
    });
  });
});
