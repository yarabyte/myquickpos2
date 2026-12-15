import { describe, expect, it } from "vitest";
import {
  applyCatalogProductToLine,
  emptyQuoteLineDraft,
  filterCatalogProducts,
  quoteDraftLineTotalTtc,
  quoteDraftTotalTtc,
  quoteLineDraftsToPayload,
  quoteLinesFromServer,
  reorderQuoteLines,
  setQuoteLineLabel,
} from "@/server/domain/quote-lines";

const buffet = {
  id: "p1",
  name: "Buffet midi",
  priceTtc: 5000,
  vatRateBp: 1925,
  isAvailable: true,
};

const eau = {
  id: "p2",
  name: "Eau 1,5L",
  priceTtc: 1000,
  vatRateBp: 1925,
  isAvailable: true,
};

const unavailable = {
  id: "p3",
  name: "Buffet soir",
  priceTtc: 6500,
  vatRateBp: 1925,
  isAvailable: false,
};

describe("quote-lines", () => {
  it("remplit une ligne depuis un produit catalogue", () => {
    const line = applyCatalogProductToLine(emptyQuoteLineDraft(), buffet);
    expect(line).toMatchObject({
      label: "Buffet midi",
      qty: "1",
      unitPrice: "5000",
      vatRateBp: 1925,
      productId: "p1",
    });
    expect(line.clientId).toEqual(expect.any(String));
  });

  it("efface productId quand le libellé est modifié à la main", () => {
    const linked = applyCatalogProductToLine(emptyQuoteLineDraft(), buffet);
    const edited = setQuoteLineLabel(linked, "Buffet midi VIP");
    expect(edited.productId).toBeUndefined();
    expect(edited.label).toBe("Buffet midi VIP");
    expect(edited.unitPrice).toBe("5000");
    expect(edited.clientId).toBe(linked.clientId);
  });

  it("filtre le catalogue par nom et ignore les indisponibles", () => {
    expect(
      filterCatalogProducts([buffet, eau, unavailable], "buf").map((p) => p.id),
    ).toEqual(["p1"]);
    expect(filterCatalogProducts([buffet, eau], "")).toEqual([]);
  });

  it("mappe les drafts vers le payload avec productId optionnel", () => {
    const payload = quoteLineDraftsToPayload([
      applyCatalogProductToLine(emptyQuoteLineDraft(), buffet),
      {
        clientId: "c2",
        label: "Location salle",
        qty: "2",
        unitPrice: "10000",
        vatRateBp: 0,
      },
    ]);
    expect(payload).toEqual([
      {
        label: "Buffet midi",
        qty: 1,
        unitPrice: 5000,
        vatRateBp: 1925,
        productId: "p1",
      },
      {
        label: "Location salle",
        qty: 2,
        unitPrice: 10000,
        vatRateBp: 0,
      },
    ]);
  });

  it("recharge les lignes serveur avec productId et TVA", () => {
    const drafts = quoteLinesFromServer([
      {
        label: "Buffet midi",
        qty: 2,
        unitPrice: 5000,
        vatRateBp: 1925,
        productId: "p1",
      },
    ]);
    expect(drafts[0]).toMatchObject({
      label: "Buffet midi",
      qty: "2",
      unitPrice: "5000",
      productId: "p1",
      vatRateBp: 1925,
    });
    expect(drafts[0]?.clientId).toEqual(expect.any(String));
  });

  it("calcule le total TTC en live pendant la saisie", () => {
    expect(
      quoteDraftLineTotalTtc({
        qty: "3",
        unitPrice: "5000",
      }),
    ).toBe(15_000);
    expect(
      quoteDraftTotalTtc([
        {
          qty: "3",
          unitPrice: "5000",
        },
        {
          qty: "2",
          unitPrice: "1000",
        },
        emptyQuoteLineDraft(),
      ]),
    ).toBe(17_000);
    expect(
      quoteDraftTotalTtc([
        { qty: "", unitPrice: "5000" },
        { qty: "abc", unitPrice: "1000" },
      ]),
    ).toBe(0);
  });

  it("réordonne les lignes par clientId", () => {
    const a = { ...emptyQuoteLineDraft(), clientId: "a", label: "A" };
    const b = { ...emptyQuoteLineDraft(), clientId: "b", label: "B" };
    const c = { ...emptyQuoteLineDraft(), clientId: "c", label: "C" };
    expect(
      reorderQuoteLines([a, b, c], "a", "c").map((l) => l.clientId),
    ).toEqual(["b", "c", "a"]);
    expect(
      reorderQuoteLines([a, b, c], "c", "a").map((l) => l.clientId),
    ).toEqual(["c", "a", "b"]);
    expect(reorderQuoteLines([a, b], "a", "a")).toEqual([a, b]);
    expect(reorderQuoteLines([a, b], "x", "b")).toEqual([a, b]);
  });
});
