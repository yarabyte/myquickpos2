export const VoucherStatus = {
  PENDING_PAYMENT: "PENDING_PAYMENT",
  ACTIVE: "ACTIVE",
  TRANSFER_PENDING: "TRANSFER_PENDING",
  REDEEMED: "REDEEMED",
  EXPIRED: "EXPIRED",
  CANCELLED: "CANCELLED",
} as const;

export type VoucherStatus = (typeof VoucherStatus)[keyof typeof VoucherStatus];

export type VoucherSnapshot = {
  status: VoucherStatus;
  expiresAt: Date | null;
  transferredOnce: boolean;
};

export type VoucherEvent =
  | "ACTIVATE"
  | "START_TRANSFER"
  | "ACCEPT_TRANSFER"
  | "CANCEL_TRANSFER"
  | "REDEEM"
  | "EXPIRE"
  | "CANCEL";

const TRANSITIONS: Record<
  VoucherStatus,
  Partial<Record<VoucherEvent, VoucherStatus>>
> = {
  PENDING_PAYMENT: {
    ACTIVATE: "ACTIVE",
    CANCEL: "CANCELLED",
    EXPIRE: "EXPIRED",
  },
  ACTIVE: {
    START_TRANSFER: "TRANSFER_PENDING",
    REDEEM: "REDEEMED",
    EXPIRE: "EXPIRED",
    CANCEL: "CANCELLED",
  },
  TRANSFER_PENDING: {
    ACCEPT_TRANSFER: "ACTIVE",
    CANCEL_TRANSFER: "ACTIVE",
    EXPIRE: "EXPIRED",
    CANCEL: "CANCELLED",
  },
  REDEEMED: {},
  EXPIRED: {},
  CANCELLED: {},
};

export function canVoucherTransition(
  from: VoucherStatus,
  event: VoucherEvent,
): boolean {
  return Boolean(TRANSITIONS[from]?.[event]);
}

export function transitionVoucher(
  from: VoucherStatus,
  event: VoucherEvent,
): VoucherStatus {
  const next = TRANSITIONS[from]?.[event];
  if (!next) {
    throw new Error("INVALID_VOUCHER_TRANSITION");
  }
  return next;
}

/**
 * Effective status considering expiry clock. Does not mutate; callers persist.
 */
export function voucherState(
  voucher: VoucherSnapshot,
  now: Date = new Date(),
): VoucherStatus {
  if (
    voucher.status === "ACTIVE" ||
    voucher.status === "PENDING_PAYMENT" ||
    voucher.status === "TRANSFER_PENDING"
  ) {
    if (voucher.expiresAt && voucher.expiresAt.getTime() <= now.getTime()) {
      return "EXPIRED";
    }
  }
  return voucher.status;
}

export function assertRedeemable(
  voucher: VoucherSnapshot,
  now: Date = new Date(),
): void {
  const state = voucherState(voucher, now);
  if (state === "EXPIRED") {
    throw new Error("VOUCHER_EXPIRED");
  }
  if (state === "REDEEMED") {
    throw new Error("VOUCHER_ALREADY_USED");
  }
  if (state === "CANCELLED") {
    throw new Error("VOUCHER_CANCELLED");
  }
  if (state === "PENDING_PAYMENT") {
    throw new Error("VOUCHER_UNPAID");
  }
  if (state === "TRANSFER_PENDING") {
    throw new Error("VOUCHER_TRANSFER_PENDING");
  }
  if (state !== "ACTIVE") {
    throw new Error("VOUCHER_NOT_REDEEMABLE");
  }
}

export function assertCanStartTransfer(
  voucher: VoucherSnapshot,
  now: Date = new Date(),
): void {
  assertRedeemable(voucher, now);
  if (voucher.transferredOnce) {
    throw new Error("VOUCHER_ALREADY_TRANSFERRED");
  }
}
