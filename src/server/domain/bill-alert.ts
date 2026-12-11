/** Remind cashier while an “addition demandée” stays unprocessed. */
export const BILL_REQUEST_REMIND_MS = 3 * 60 * 1000;

export function shouldRemindBillRequest(input: {
  lastAlertAtMs: number;
  nowMs: number;
  intervalMs?: number;
}): boolean {
  const interval = input.intervalMs ?? BILL_REQUEST_REMIND_MS;
  if (interval <= 0) return false;
  return input.nowMs - input.lastAlertAtMs >= interval;
}
