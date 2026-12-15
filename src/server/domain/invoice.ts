import type { Money } from "@/lib/money";
import { assertMoney } from "@/lib/money";

export type InvoiceLike = {
  totalTtc: Money;
  dueDate: Date;
  status: "ISSUED" | "PARTIALLY_PAID" | "PAID" | "OVERDUE" | "CANCELLED";
};

export type PaymentLike = {
  amount: Money;
};

export type CreditNoteLike = {
  totalTtc: Money;
};

/** current = non échue ; autres = jours de retard. */
export type AgingBucket = "current" | "0-30" | "31-60" | ">60";

export type AgingEntry = {
  invoiceId: string;
  companyId: string;
  balance: Money;
  dueDate: Date;
  bucket: AgingBucket;
};

const MS_PER_DAY = 86_400_000;

/** Remaining balance after payments and credit notes (never negative). */
export function invoiceBalance(
  invoice: Pick<InvoiceLike, "totalTtc">,
  payments: readonly PaymentLike[],
  creditNotes: readonly CreditNoteLike[] = [],
): Money {
  assertMoney(invoice.totalTtc);
  let paid = 0;
  for (const p of payments) {
    assertMoney(p.amount);
    paid += p.amount;
  }
  let credited = 0;
  for (const c of creditNotes) {
    assertMoney(c.totalTtc);
    credited += c.totalTtc;
  }
  return Math.max(0, invoice.totalTtc - paid - credited) as Money;
}

/**
 * Derive invoice status from balance, due date and cancel flag.
 * CANCELLED wins; PAID when balance is 0; OVERDUE when past due with balance;
 * PARTIALLY_PAID when some payments; else ISSUED.
 */
export function invoiceStatus(
  invoice: Pick<InvoiceLike, "totalTtc" | "dueDate" | "status">,
  payments: readonly PaymentLike[],
  creditNotes: readonly CreditNoteLike[] = [],
  now: Date = new Date(),
): InvoiceLike["status"] {
  if (invoice.status === "CANCELLED") {
    return "CANCELLED";
  }
  const balance = invoiceBalance(invoice, payments, creditNotes);
  if (balance === 0) {
    return "PAID";
  }
  const paid = payments.reduce((s, p) => s + p.amount, 0);
  const pastDue = now.getTime() > invoice.dueDate.getTime();
  if (pastDue) {
    return "OVERDUE";
  }
  if (paid > 0) {
    return "PARTIALLY_PAID";
  }
  return "ISSUED";
}

/** Deposit amount from total and percentage (0–100), rounded to integer XAF. */
export function depositAmount(total: Money, pct: number): Money {
  assertMoney(total);
  if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
    throw new Error("INVALID_DEPOSIT_PCT");
  }
  return Math.round((total * pct) / 100) as Money;
}

/**
 * Live preview while typing deposit total + % in the admin form.
 * Returns null when the inputs are incomplete or invalid.
 */
export function liveDepositPreview(
  totalRaw: string,
  pctRaw: string,
): Money | null {
  const total = Number.parseInt(totalRaw, 10);
  const pct = Number.parseFloat(pctRaw.replace(",", "."));
  if (!Number.isFinite(total) || total < 0) return null;
  if (!Number.isFinite(pct) || pct < 0 || pct > 100) return null;
  return depositAmount(total as Money, pct);
}

/**
 * Final invoice TTC after deducting deposits already paid.
 * Returns 0 if deposits cover the total.
 */
export function finalInvoice(total: Money, depositsPaid: Money): Money {
  assertMoney(total);
  assertMoney(depositsPaid);
  return Math.max(0, total - depositsPaid) as Money;
}

function daysPastDue(dueDate: Date, now: Date): number {
  const diff = now.getTime() - dueDate.getTime();
  if (diff <= 0) {
    return 0;
  }
  return Math.floor(diff / MS_PER_DAY);
}

export function agingBucketFor(dueDate: Date, now: Date): AgingBucket {
  const days = daysPastDue(dueDate, now);
  if (days <= 0) {
    return "current";
  }
  if (days <= 30) {
    return "0-30";
  }
  if (days <= 60) {
    return "31-60";
  }
  return ">60";
}

/** Open invoices with balance, bucketed by age (incl. non échues). */
export function agingBuckets(
  invoices: readonly {
    id: string;
    companyId: string;
    totalTtc: Money;
    dueDate: Date;
    status: InvoiceLike["status"];
    payments: readonly PaymentLike[];
    creditNotes?: readonly CreditNoteLike[];
  }[],
  now: Date = new Date(),
): AgingEntry[] {
  const result: AgingEntry[] = [];
  for (const inv of invoices) {
    if (inv.status === "CANCELLED" || inv.status === "PAID") {
      continue;
    }
    const balance = invoiceBalance(inv, inv.payments, inv.creditNotes ?? []);
    if (balance === 0) {
      continue;
    }
    result.push({
      invoiceId: inv.id,
      companyId: inv.companyId,
      balance,
      dueDate: inv.dueDate,
      bucket: agingBucketFor(inv.dueDate, now),
    });
  }
  return result;
}

/**
 * Reminder dates from due date + day offsets (e.g. [0, 7, 15] → J+0, J+7, J+15).
 * Offsets must be non-negative integers, returned sorted ascending unique.
 */
export function reminderSchedule(
  dueDate: Date,
  offsets: readonly number[] = [0, 7, 15],
): Date[] {
  const unique = [...new Set(offsets)]
    .filter((o) => Number.isInteger(o) && o >= 0)
    .sort((a, b) => a - b);
  if (unique.length === 0) {
    throw new Error("INVALID_REMINDER_OFFSETS");
  }
  return unique.map((days) => new Date(dueDate.getTime() + days * MS_PER_DAY));
}

export type InvoiceDashboardSummary = {
  outstanding: Money;
  openCount: number;
  /** Not yet due (aging bucket current). */
  pendingCount: number;
  pendingAmount: Money;
  /** Past due (all overdue aging buckets). */
  overdueCount: number;
  overdueAmount: Money;
  aging: Record<AgingBucket, Money>;
};

/** Aggregate open-invoice aging into dashboard KPIs. */
export function summarizeInvoiceDashboard(
  entries: readonly AgingEntry[],
  totalsByBucket: Readonly<Record<AgingBucket, number>>,
): InvoiceDashboardSummary {
  const aging: Record<AgingBucket, Money> = {
    current: totalsByBucket.current as Money,
    "0-30": totalsByBucket["0-30"] as Money,
    "31-60": totalsByBucket["31-60"] as Money,
    ">60": totalsByBucket[">60"] as Money,
  };
  const overdueAmount = (aging["0-30"] +
    aging["31-60"] +
    aging[">60"]) as Money;
  let overdueCount = 0;
  let pendingCount = 0;
  for (const entry of entries) {
    if (entry.bucket === "current") pendingCount += 1;
    else overdueCount += 1;
  }
  return {
    outstanding: (aging.current + overdueAmount) as Money,
    openCount: entries.length,
    pendingCount,
    pendingAmount: aging.current,
    overdueCount,
    overdueAmount,
    aging,
  };
}

/** Whether a new payment amount is allowed given remaining balance. */
export function canAcceptPayment(
  invoice: Pick<InvoiceLike, "totalTtc" | "status">,
  payments: readonly PaymentLike[],
  amount: Money,
  creditNotes: readonly CreditNoteLike[] = [],
): boolean {
  if (invoice.status === "CANCELLED" || invoice.status === "PAID") {
    return false;
  }
  assertMoney(amount);
  if (amount <= 0) {
    return false;
  }
  const balance = invoiceBalance(invoice, payments, creditNotes);
  return amount <= balance;
}
