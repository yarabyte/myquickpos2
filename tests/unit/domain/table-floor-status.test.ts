import { describe, expect, it } from "vitest";
import {
  aggregateFloorSummary,
  deriveFloorStatuses,
  floorStatusForTable,
} from "@/server/domain/table-floor-status";

describe("table-floor-status", () => {
  const orders = [
    { tableId: "t1", status: "OPEN" as const },
    { tableId: "t2", status: "SENT" as const },
    { tableId: "t3", status: "SENT" as const },
  ];

  it("dérive FREE sans commande", () => {
    expect(floorStatusForTable("t9", orders)).toBe("FREE");
  });

  it("dérive OCCUPIED pour OPEN", () => {
    expect(floorStatusForTable("t1", orders)).toBe("OCCUPIED");
  });

  it("dérive AT_CASHIER pour SENT non payée", () => {
    expect(floorStatusForTable("t2", orders)).toBe("AT_CASHIER");
  });

  it("priorise BILL_REQUESTED si table DB en addition (1 commande)", () => {
    expect(floorStatusForTable("t3", orders, "BILL_REQUESTED")).toBe(
      "BILL_REQUESTED",
    );
  });

  it("ignore les commandes sans tableId", () => {
    expect(
      floorStatusForTable("t1", [{ tableId: null, status: "SENT" }, ...orders]),
    ).toBe("OCCUPIED");
  });

  it("multi-groupes : AT_CASHIER si au moins un SENT", () => {
    expect(
      floorStatusForTable("t5", [
        { tableId: "t5", status: "OPEN" },
        { tableId: "t5", status: "SENT" },
      ]),
    ).toBe("AT_CASHIER");
  });

  it("multi-groupes : BILL_REQUESTED seulement si tous ont demandé", () => {
    expect(
      floorStatusForTable("t5", [
        { tableId: "t5", status: "OPEN", billRequested: true },
        { tableId: "t5", status: "OPEN", billRequested: false },
      ]),
    ).toBe("OCCUPIED");
    expect(
      floorStatusForTable("t5", [
        { tableId: "t5", status: "SENT", billRequested: true },
        { tableId: "t5", status: "OPEN", billRequested: true },
      ]),
    ).toBe("BILL_REQUESTED");
  });

  it("construit la carte pour toutes les tables", () => {
    expect(
      deriveFloorStatuses(
        [
          { id: "t1", status: "OCCUPIED" },
          { id: "t2", status: "OCCUPIED" },
          { id: "t4", status: "FREE" },
        ],
        orders,
      ),
    ).toEqual({
      t1: "OCCUPIED",
      t2: "AT_CASHIER",
      t4: "FREE",
    });
  });

  it("agrège totaux multi-groupes", () => {
    expect(
      aggregateFloorSummary("t5", [
        { tableId: "t5", covers: 2, totalTtc: 5000, articleCount: 2 },
        { tableId: "t5", covers: 2, totalTtc: 7000, articleCount: 3 },
        { tableId: "t9", covers: 4, totalTtc: 1000, articleCount: 1 },
      ]),
    ).toEqual({
      totalTtc: 12_000,
      covers: 4,
      articleCount: 5,
      partyCount: 2,
    });
  });

  it("compte un seul groupe sur une table", () => {
    expect(
      aggregateFloorSummary("t1", [
        { tableId: "t1", covers: 4, totalTtc: 5000, articleCount: 1 },
      ]),
    ).toEqual({
      totalTtc: 5000,
      covers: 4,
      articleCount: 1,
      partyCount: 1,
    });
  });
});
