import { describe, expect, it } from "vitest";
import {
  assertCanStartTransfer,
  assertRedeemable,
  canVoucherTransition,
  transitionVoucher,
  voucherState,
} from "@/server/domain/voucher-fsm";

describe("voucher FSM", () => {
  it("active un bon PENDING_PAYMENT", () => {
    expect(transitionVoucher("PENDING_PAYMENT", "ACTIVATE")).toBe("ACTIVE");
  });

  it("refuse de racheter un bon non actif", () => {
    expect(canVoucherTransition("PENDING_PAYMENT", "REDEEM")).toBe(false);
    expect(() => transitionVoucher("REDEEMED", "REDEEM")).toThrow(
      "INVALID_VOUCHER_TRANSITION",
    );
  });

  it("marque EXPIRED si expiresAt dépassé", () => {
    const now = new Date("2026-03-10T12:00:00Z");
    expect(
      voucherState(
        {
          status: "ACTIVE",
          expiresAt: new Date("2026-03-09T12:00:00Z"),
          transferredOnce: false,
        },
        now,
      ),
    ).toBe("EXPIRED");
  });

  it("autorise le redeem d'un bon ACTIVE non expiré", () => {
    expect(() =>
      assertRedeemable(
        {
          status: "ACTIVE",
          expiresAt: new Date("2026-04-01T00:00:00Z"),
          transferredOnce: false,
        },
        new Date("2026-03-10T00:00:00Z"),
      ),
    ).not.toThrow();
  });

  it("refuse un second transfert", () => {
    expect(() =>
      assertCanStartTransfer({
        status: "ACTIVE",
        expiresAt: null,
        transferredOnce: true,
      }),
    ).toThrow("VOUCHER_ALREADY_TRANSFERRED");
  });

  it("cycle transfert : START → ACCEPT → ACTIVE", () => {
    expect(transitionVoucher("ACTIVE", "START_TRANSFER")).toBe(
      "TRANSFER_PENDING",
    );
    expect(transitionVoucher("TRANSFER_PENDING", "ACCEPT_TRANSFER")).toBe(
      "ACTIVE",
    );
    expect(transitionVoucher("TRANSFER_PENDING", "CANCEL_TRANSFER")).toBe(
      "ACTIVE",
    );
  });

  it.each([
    ["ACTIVE", "REDEEM", "REDEEMED"],
    ["ACTIVE", "CANCEL", "CANCELLED"],
    ["PENDING_PAYMENT", "EXPIRE", "EXPIRED"],
  ] as const)("%s + %s → %s", (from, event, to) => {
    expect(transitionVoucher(from, event)).toBe(to);
  });
});
