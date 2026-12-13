/** Verrouillage tablette salle après inactivité (ms). */
export const TABLET_IDLE_LOCK_MS = 60_000;

export function isIdleExpired(
  lastActivityAt: number,
  now: number,
  idleMs: number = TABLET_IDLE_LOCK_MS,
): boolean {
  if (!Number.isFinite(lastActivityAt) || !Number.isFinite(now)) return false;
  if (!Number.isInteger(idleMs) || idleMs < 1_000) return false;
  return now - lastActivityAt >= idleMs;
}
