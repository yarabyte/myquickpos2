export const PIN_MAX_FAILURES = 5;
export const PIN_LOCK_MS = 5 * 60 * 1000;
export const PIN_MIN_LENGTH = 4;
export const PIN_MAX_LENGTH = 4;

export type PinFailureState = {
  failedPinCount: number;
  lockedUntil: Date | null;
};

export function isPinFormatValid(pin: string): boolean {
  return new RegExp(`^\\d{${PIN_MIN_LENGTH},${PIN_MAX_LENGTH}}$`).test(pin);
}

export function nextPinFailureState(
  state: PinFailureState,
  now: Date = new Date(),
): PinFailureState {
  const failedPinCount = state.failedPinCount + 1;
  if (failedPinCount >= PIN_MAX_FAILURES) {
    return {
      failedPinCount,
      lockedUntil: new Date(now.getTime() + PIN_LOCK_MS),
    };
  }
  return { failedPinCount, lockedUntil: null };
}

export function resetPinFailureState(): PinFailureState {
  return { failedPinCount: 0, lockedUntil: null };
}

export function isPinLocked(
  lockedUntil: Date | null,
  now: Date = new Date(),
): boolean {
  return lockedUntil !== null && lockedUntil.getTime() > now.getTime();
}
