export type LoyaltyCountMode = "PER_COVER" | "PER_VISIT";

export type LoyaltyRuleSnapshot = {
  version: number;
  x: number;
  y: number;
  eligibleProductIds: readonly string[];
  rewardValidityDays: number;
  countMode: LoyaltyCountMode;
  countVouchers: boolean;
};

export type LoyaltyLedgerEntry = {
  delta: number;
  reason: "PURCHASE" | "REWARD_ISSUED" | "ADJUSTMENT";
  ruleVersion: number;
  ticketId?: string | null;
};

export type TicketLineForLoyalty = {
  productId: string;
  qty: number;
  unitPrice: number;
  /** True when the line was paid/covered by a voucher (0 XAF buffet). */
  paidByVoucher?: boolean;
};

/**
 * Credits earned from a paid ticket under the active rule.
 * PER_COVER: sum of eligible buffet qty (covers).
 * PER_VISIT: 1 if at least one eligible line, else 0.
 */
export function creditsFromTicket(
  lines: readonly TicketLineForLoyalty[],
  rule: LoyaltyRuleSnapshot,
): number {
  if (rule.x < 1 || rule.y < 1) {
    throw new Error("INVALID_RULE");
  }
  const eligible = lines.filter((l) => {
    if (!rule.eligibleProductIds.includes(l.productId)) {
      return false;
    }
    if (l.paidByVoucher && !rule.countVouchers) {
      return false;
    }
    return l.qty > 0;
  });
  if (eligible.length === 0) {
    return 0;
  }
  if (rule.countMode === "PER_VISIT") {
    return 1;
  }
  return eligible.reduce((sum, l) => sum + l.qty, 0);
}

/** Net purchase credits remaining after rewards (and adjustments). */
export function loyaltyProgress(
  ledger: readonly LoyaltyLedgerEntry[],
  rule: LoyaltyRuleSnapshot,
): { balance: number; towardNext: number; cyclesReady: number } {
  const balance = ledger.reduce((sum, e) => sum + e.delta, 0);
  if (balance < 0) {
    return { balance, towardNext: 0, cyclesReady: 0 };
  }
  const cyclesReady = Math.floor(balance / rule.x);
  const towardNext = balance % rule.x;
  return { balance, towardNext, cyclesReady };
}

export function shouldIssueReward(
  balance: number,
  rule: LoyaltyRuleSnapshot,
): boolean {
  if (rule.x < 1 || rule.y < 1) {
    throw new Error("INVALID_RULE");
  }
  return balance >= rule.x;
}

/**
 * When issuing a reward, debit `x` from balance and return how many reward
 * vouchers to create (`y` per cycle, floored).
 */
export function rewardIssuePlan(
  balance: number,
  rule: LoyaltyRuleSnapshot,
): { vouchersToIssue: number; debit: number } | null {
  if (!shouldIssueReward(balance, rule)) {
    return null;
  }
  const cycles = Math.floor(balance / rule.x);
  return {
    vouchersToIssue: cycles * rule.y,
    debit: cycles * rule.x,
  };
}

/**
 * Rule changes: historical ledger deltas are kept; new purchases use the new
 * rule version. Progress is always computed on the full ledger with the
 * *current* rule thresholds (counters conserved).
 */
export function assertValidRule(rule: LoyaltyRuleSnapshot): void {
  if (!Number.isInteger(rule.x) || rule.x < 1) {
    throw new Error("INVALID_RULE_X");
  }
  if (!Number.isInteger(rule.y) || rule.y < 1) {
    throw new Error("INVALID_RULE_Y");
  }
  if (
    !Number.isInteger(rule.rewardValidityDays) ||
    rule.rewardValidityDays < 1
  ) {
    throw new Error("INVALID_VALIDITY");
  }
  if (rule.countMode !== "PER_COVER" && rule.countMode !== "PER_VISIT") {
    throw new Error("INVALID_COUNT_MODE");
  }
}
