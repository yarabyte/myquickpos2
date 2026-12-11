import { describe, expect, it } from "vitest";
import { computeChange } from "@/server/domain/change";
import { applyDiscount } from "@/server/domain/discount";
import { canTransition } from "@/server/domain/order-fsm";
import { ttcToHt } from "@/server/domain/order-totals";
import { splitBill } from "@/server/domain/split-bill";

describe("domaine smoke", () => {
  it("change", () => {
    expect(computeChange(1000, 2000)).toBe(1000);
  });

  it("discount", () => {
    expect(
      applyDiscount({ baseTtc: 10_000, type: "PERCENT", value: 10 }),
    ).toEqual({ discountAmount: 1000, netTtc: 9000 });
  });

  it("order fsm", () => {
    expect(canTransition("OPEN", "send")).toBe(true);
  });

  it("order totals helpers", () => {
    expect(ttcToHt(11925, 1925)).toBeTypeOf("number");
  });

  it("split bill equal", () => {
    expect(splitBill({ mode: "EQUAL", totalTtc: 1000, parts: 2 })).toEqual([
      500, 500,
    ]);
  });
});
