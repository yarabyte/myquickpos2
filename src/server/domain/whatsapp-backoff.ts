export const WHATSAPP_BASE_BACKOFF_MS = 30_000;
export const WHATSAPP_MAX_BACKOFF_MS = 30 * 60_000;
export const WHATSAPP_MAX_ATTEMPTS = 8;

/** Exponential backoff: base * 2^attempts, capped. */
export function computeWhatsAppBackoffMs(attempts: number): number {
  if (attempts < 0) {
    throw new Error("INVALID_ATTEMPTS");
  }
  const delay = WHATSAPP_BASE_BACKOFF_MS * 2 ** attempts;
  return Math.min(delay, WHATSAPP_MAX_BACKOFF_MS);
}

export function nextAttemptAt(attempts: number, now: Date = new Date()): Date {
  return new Date(now.getTime() + computeWhatsAppBackoffMs(attempts));
}

export function shouldGiveUp(attempts: number): boolean {
  return attempts >= WHATSAPP_MAX_ATTEMPTS;
}
