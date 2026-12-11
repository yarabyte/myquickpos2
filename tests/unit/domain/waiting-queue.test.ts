import { describe, expect, it } from "vitest";
import {
  groupWaitingByTable,
  waitingUrgencyScore,
  type WaitingParty,
} from "@/server/domain/waiting-queue";

function party(
  partial: Partial<WaitingParty> & Pick<WaitingParty, "id">,
): WaitingParty {
  return {
    tableId: "t1",
    tableTitle: "T1",
    partyLabel: "Groupe 1",
    totalTtc: 1000,
    status: "SENT",
    billRequested: false,
    covers: 2,
    ...partial,
  };
}

describe("waitingUrgencyScore", () => {
  it("priorise addition puis SENT puis comptoir", () => {
    expect(
      waitingUrgencyScore({
        billRequested: true,
        status: "SENT",
        tableId: "t1",
      }),
    ).toBeGreaterThan(
      waitingUrgencyScore({
        billRequested: false,
        status: "SENT",
        tableId: "t1",
      }),
    );
    expect(
      waitingUrgencyScore({
        billRequested: false,
        status: "SENT",
        tableId: null,
      }),
    ).toBeGreaterThan(
      waitingUrgencyScore({
        billRequested: false,
        status: "OPEN",
        tableId: "t1",
      }),
    );
  });
});

describe("groupWaitingByTable", () => {
  it("regroupe les groupes d’une même table", () => {
    const groups = groupWaitingByTable([
      party({ id: "a", partyLabel: "Groupe 2", totalTtc: 6500 }),
      party({ id: "b", partyLabel: "Groupe 1", totalTtc: 10000 }),
      party({
        id: "c",
        tableId: "t2",
        tableTitle: "T2",
        partyLabel: "Groupe 1",
        totalTtc: 5000,
      }),
    ]);

    expect(groups).toHaveLength(2);
    const t1 = groups.find((g) => g.tableId === "t1");
    const t2 = groups.find((g) => g.tableId === "t2");
    expect(t1?.parties).toHaveLength(2);
    expect(t1?.totalTtc).toBe(16500);
    expect(t1?.covers).toBe(4);
    expect(t1?.tableTitle).toBe("T1");
    expect(t2?.parties).toHaveLength(1);
    expect(t2?.totalTtc).toBe(5000);
  });

  it("laisse chaque vente comptoir sur sa propre carte", () => {
    const groups = groupWaitingByTable([
      party({
        id: "c1",
        tableId: null,
        tableTitle: "Comptoir",
        partyLabel: "Groupe 1",
      }),
      party({
        id: "c2",
        tableId: null,
        tableTitle: "Comptoir",
        partyLabel: "Groupe 1",
      }),
    ]);
    expect(groups).toHaveLength(2);
    expect(groups.map((g) => g.key).sort()).toEqual(["solo:c1", "solo:c2"]);
  });

  it("remonte une table avec addition demandée", () => {
    const groups = groupWaitingByTable([
      party({ id: "quiet", tableId: "t2", tableTitle: "T2", status: "OPEN" }),
      party({
        id: "urgent",
        tableId: "t1",
        tableTitle: "T1",
        billRequested: true,
      }),
    ]);
    expect(groups[0]?.tableId).toBe("t1");
    expect(groups[0]?.billRequested).toBe(true);
  });

  it("trie les parties urgentes en tête dans la carte", () => {
    const groups = groupWaitingByTable([
      party({ id: "open", partyLabel: "Groupe 1", status: "OPEN" }),
      party({
        id: "bill",
        partyLabel: "Groupe 2",
        billRequested: true,
        status: "SENT",
      }),
    ]);
    expect(groups[0]?.parties.map((p) => p.id)).toEqual(["bill", "open"]);
  });
});
