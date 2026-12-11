import { describe, expect, it } from "vitest";
import {
  ORDER_ACTIONS,
  canTransition,
  type OrderAction,
  type OrderStatus,
} from "@/server/domain/order-fsm";

const statuses: OrderStatus[] = ["OPEN", "SENT", "PAID", "VOID"];

describe("canTransition", () => {
  it("autorise OPEN → send / void / addLine / requestBill", () => {
    expect(canTransition("OPEN", "send")).toBe(true);
    expect(canTransition("OPEN", "void")).toBe(true);
    expect(canTransition("OPEN", "addLine")).toBe(true);
    expect(canTransition("OPEN", "requestBill")).toBe(true);
    expect(canTransition("OPEN", "pay")).toBe(false);
  });

  it("autorise SENT → addLine / pay / void / requestBill / transfer", () => {
    expect(canTransition("SENT", "addLine")).toBe(true);
    expect(canTransition("SENT", "pay")).toBe(true);
    expect(canTransition("SENT", "void")).toBe(true);
    expect(canTransition("SENT", "requestBill")).toBe(true);
    expect(canTransition("SENT", "transfer")).toBe(true);
    expect(canTransition("SENT", "send")).toBe(true);
  });

  it("refuse toute mutation sur PAID ou VOID", () => {
    for (const action of Object.values(ORDER_ACTIONS) as OrderAction[]) {
      expect(canTransition("PAID", action)).toBe(false);
      expect(canTransition("VOID", action)).toBe(false);
    }
  });

  it("couvre toutes les combinaisons status × action (branches)", () => {
    const allowed = new Set([
      "OPEN:addLine",
      "OPEN:send",
      "OPEN:void",
      "OPEN:requestBill",
      "OPEN:transfer",
      "OPEN:merge",
      "SENT:addLine",
      "SENT:send",
      "SENT:pay",
      "SENT:void",
      "SENT:requestBill",
      "SENT:transfer",
      "SENT:merge",
    ]);
    for (const status of statuses) {
      for (const action of Object.values(ORDER_ACTIONS) as OrderAction[]) {
        const key = `${status}:${action}`;
        expect(canTransition(status, action)).toBe(allowed.has(key));
      }
    }
  });
});
