import { describe, expect, it } from "vitest";
import {
  creditsFromTicket,
  loyaltyProgress,
  rewardIssuePlan,
  shouldIssueReward,
  type LoyaltyRuleSnapshot,
} from "@/server/domain/loyalty";

const rule: LoyaltyRuleSnapshot = {
  version: 1,
  x: 5,
  y: 1,
  eligibleProductIds: ["buffet-a", "buffet-b"],
  rewardValidityDays: 30,
  countMode: "PER_COVER",
  countVouchers: false,
};

describe("creditsFromTicket", () => {
  it("compte les couverts éligibles (PER_COVER)", () => {
    expect(
      creditsFromTicket(
        [
          { productId: "buffet-a", qty: 2, unitPrice: 5000 },
          { productId: "boisson", qty: 3, unitPrice: 1000 },
        ],
        rule,
      ),
    ).toBe(2);
  });

  it("compte 1 par visite (PER_VISIT)", () => {
    expect(
      creditsFromTicket(
        [
          { productId: "buffet-a", qty: 3, unitPrice: 5000 },
          { productId: "buffet-b", qty: 2, unitPrice: 5000 },
        ],
        { ...rule, countMode: "PER_VISIT" },
      ),
    ).toBe(1);
  });

  it("ignore les lignes payées par bon si countVouchers=false", () => {
    expect(
      creditsFromTicket(
        [{ productId: "buffet-a", qty: 1, unitPrice: 0, paidByVoucher: true }],
        rule,
      ),
    ).toBe(0);
  });

  it("compte les bons si countVouchers=true", () => {
    expect(
      creditsFromTicket(
        [{ productId: "buffet-a", qty: 1, unitPrice: 0, paidByVoucher: true }],
        { ...rule, countVouchers: true },
      ),
    ).toBe(1);
  });
});

describe("loyaltyProgress / rewards", () => {
  it("calcule la progression vers la récompense", () => {
    const ledger = [
      { delta: 2, reason: "PURCHASE" as const, ruleVersion: 1 },
      { delta: 2, reason: "PURCHASE" as const, ruleVersion: 1 },
    ];
    expect(loyaltyProgress(ledger, rule)).toEqual({
      balance: 4,
      towardNext: 4,
      cyclesReady: 0,
    });
  });

  it("émet une récompense quand balance >= x", () => {
    expect(shouldIssueReward(5, rule)).toBe(true);
    expect(rewardIssuePlan(5, rule)).toEqual({
      vouchersToIssue: 1,
      debit: 5,
    });
    expect(rewardIssuePlan(11, rule)).toEqual({
      vouchersToIssue: 2,
      debit: 10,
    });
  });

  it("conserve les compteurs après changement de règle", () => {
    const ledger = [
      { delta: 4, reason: "PURCHASE" as const, ruleVersion: 1 },
      { delta: 2, reason: "PURCHASE" as const, ruleVersion: 2 },
    ];
    const newRule = { ...rule, version: 2, x: 3, y: 1 };
    // Balance 6 conservée ; seuil x=3 → 2 cycles
    expect(loyaltyProgress(ledger, newRule)).toEqual({
      balance: 6,
      towardNext: 0,
      cyclesReady: 2,
    });
  });

  it("débité REWARD_ISSUED réduit la balance", () => {
    const ledger = [
      { delta: 5, reason: "PURCHASE" as const, ruleVersion: 1 },
      { delta: -5, reason: "REWARD_ISSUED" as const, ruleVersion: 1 },
    ];
    expect(loyaltyProgress(ledger, rule).balance).toBe(0);
  });
});
