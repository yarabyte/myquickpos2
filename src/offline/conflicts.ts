export const PRICE_GRACE_MS = 24 * 60 * 60 * 1000;

export type ConflictDecision =
  | { outcome: "applied"; usePrice?: number }
  | { outcome: "rejected"; reason: string };

export function resolveTableConflict(input: {
  localStatus: string;
  serverStatus: string;
  serverHasPaidOrder: boolean;
}): ConflictDecision {
  if (input.serverHasPaidOrder) {
    return { outcome: "rejected", reason: "TABLE_ALREADY_SETTLED" };
  }
  return { outcome: "applied" };
}

export function resolveLinePriceConflict(input: {
  snapshotPrice: number;
  catalogPrice: number | null;
  snapshotAt: number;
  now: number;
  productExists: boolean;
  productAvailable: boolean;
}): ConflictDecision {
  if (!input.productExists || !input.productAvailable) {
    return { outcome: "rejected", reason: "PRODUCT_REMOVED" };
  }

  if (
    input.catalogPrice !== null &&
    input.catalogPrice !== input.snapshotPrice
  ) {
    const age = input.now - input.snapshotAt;
    if (age > PRICE_GRACE_MS) {
      return { outcome: "rejected", reason: "PRICE_STALE" };
    }
  }

  return { outcome: "applied", usePrice: input.snapshotPrice };
}
