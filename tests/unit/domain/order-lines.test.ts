import { describe, expect, it } from "vitest";
import { orderHasActiveLines } from "@/server/domain/order-lines";

describe("lignes actives d’un groupe", () => {
  it("considère un groupe sans ligne comme vide", () => {
    expect(orderHasActiveLines([])).toBe(false);
  });

  it("ignore les lignes annulées", () => {
    expect(orderHasActiveLines([{ status: "VOIDED" }])).toBe(false);
  });

  it("garde le groupe dès qu’une ligne reste", () => {
    expect(
      orderHasActiveLines([{ status: "VOIDED" }, { status: "DRAFT" }]),
    ).toBe(true);
  });
});
