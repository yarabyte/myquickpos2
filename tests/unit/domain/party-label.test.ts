import { describe, expect, it } from "vitest";
import {
  assignMissingPartyLabels,
  effectivePartyLabel,
  nextPartyLabel,
} from "@/server/domain/party-label";

describe("effectivePartyLabel", () => {
  it("fallback Groupe 1 si vide", () => {
    expect(effectivePartyLabel(null)).toBe("Groupe 1");
    expect(effectivePartyLabel(undefined)).toBe("Groupe 1");
    expect(effectivePartyLabel("")).toBe("Groupe 1");
    expect(effectivePartyLabel("  ")).toBe("Groupe 1");
  });

  it("conserve le label défini", () => {
    expect(effectivePartyLabel("Groupe 2")).toBe("Groupe 2");
    expect(effectivePartyLabel(" VIP ")).toBe("VIP");
  });
});

describe("nextPartyLabel", () => {
  it("commence à Groupe 1 sans siblings", () => {
    expect(nextPartyLabel([])).toBe("Groupe 1");
  });

  it("réserve les slots des labels vides", () => {
    expect(nextPartyLabel([null])).toBe("Groupe 2");
    expect(nextPartyLabel([null, undefined, ""])).toBe("Groupe 4");
  });

  it("prend le plus petit index libre", () => {
    expect(nextPartyLabel(["Groupe 1"])).toBe("Groupe 2");
    expect(nextPartyLabel(["Groupe 1", "Groupe 2"])).toBe("Groupe 3");
    expect(nextPartyLabel(["Groupe 2"])).toBe("Groupe 1");
  });

  it("réserve un slot libre pour null si Groupe 1 existe déjà", () => {
    // null → slot 2, puis prochain libre = 3
    expect(nextPartyLabel([null, "Groupe 1"])).toBe("Groupe 3");
  });

  it("ignore les libellés non conformes", () => {
    expect(nextPartyLabel(["Comptoir", "VIP"])).toBe("Groupe 1");
  });
});

describe("assignMissingPartyLabels", () => {
  const t = (iso: string) => new Date(iso);

  it("attribue Groupe 1 au premier legacy null", () => {
    const map = assignMissingPartyLabels([
      { id: "a", partyLabel: null, createdAt: t("2026-03-10T10:00:00Z") },
    ]);
    expect(Object.fromEntries(map)).toEqual({ a: "Groupe 1" });
  });

  it("numérote plusieurs null par createdAt", () => {
    const map = assignMissingPartyLabels([
      { id: "b", partyLabel: null, createdAt: t("2026-03-10T10:01:00Z") },
      { id: "a", partyLabel: null, createdAt: t("2026-03-10T10:00:00Z") },
    ]);
    expect(Object.fromEntries(map)).toEqual({
      a: "Groupe 1",
      b: "Groupe 2",
    });
  });

  it("évite la collision avec Groupe 1 déjà pris", () => {
    const map = assignMissingPartyLabels([
      { id: "a", partyLabel: null, createdAt: t("2026-03-10T10:00:00Z") },
      {
        id: "b",
        partyLabel: "Groupe 1",
        createdAt: t("2026-03-10T09:00:00Z"),
      },
    ]);
    expect(Object.fromEntries(map)).toEqual({ a: "Groupe 2" });
  });

  it("ne renvoie rien si tous ont un label", () => {
    const map = assignMissingPartyLabels([
      {
        id: "a",
        partyLabel: "Groupe 1",
        createdAt: t("2026-03-10T10:00:00Z"),
      },
    ]);
    expect(map.size).toBe(0);
  });
});
