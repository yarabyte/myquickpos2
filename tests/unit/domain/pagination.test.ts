import { describe, expect, it } from "vitest";
import {
  ADMIN_PAGE_SIZE,
  clampPage,
  pageCount,
  pageOffset,
  pageRange,
  pageSlice,
} from "@/server/domain/pagination";

describe("pagination admin", () => {
  it("utilise 20 éléments par page par défaut", () => {
    expect(ADMIN_PAGE_SIZE).toBe(20);
    expect(pageCount(0)).toBe(1);
    expect(pageCount(20)).toBe(1);
    expect(pageCount(21)).toBe(2);
    expect(pageCount(40)).toBe(2);
    expect(pageCount(41)).toBe(3);
  });

  it("ramène une page hors limites dans la plage", () => {
    expect(clampPage(0, 45)).toBe(1);
    expect(clampPage(2, 45)).toBe(2);
    expect(clampPage(9, 45)).toBe(3);
    expect(clampPage(1, 0)).toBe(1);
  });

  it("calcule le décalage et la tranche de la page", () => {
    expect(pageOffset(1, 45)).toBe(0);
    expect(pageOffset(2, 45)).toBe(20);
    expect(pageOffset(3, 45)).toBe(40);
    expect(
      pageSlice(
        Array.from({ length: 25 }, (_, i) => i),
        2,
      ),
    ).toEqual([20, 21, 22, 23, 24]);
  });

  it("affiche la plage visible", () => {
    expect(pageRange(1, 0)).toEqual({ from: 0, to: 0 });
    expect(pageRange(1, 12)).toEqual({ from: 1, to: 12 });
    expect(pageRange(2, 45)).toEqual({ from: 21, to: 40 });
    expect(pageRange(3, 45)).toEqual({ from: 41, to: 45 });
  });
});
