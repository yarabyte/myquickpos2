/**
 * In-memory vault for manager PINs used by offline elevation.
 * Never written to Dexie / IndexedDB — only attached to the sync HTTPS request.
 */
const vault = new Map<string, string>();

export function storeElevationPin(operationId: string, pin: string): void {
  if (!/^\d{4}$/.test(pin)) {
    throw new Error("INVALID_PIN_FORMAT");
  }
  vault.set(operationId, pin);
}

export function takeElevationPin(operationId: string): string | undefined {
  const pin = vault.get(operationId);
  if (pin !== undefined) {
    vault.delete(operationId);
  }
  return pin;
}

export function peekElevationPin(operationId: string): string | undefined {
  return vault.get(operationId);
}

export function clearElevationPin(operationId: string): void {
  vault.delete(operationId);
}

/** Test-only. */
export function clearElevationPinVault(): void {
  vault.clear();
}
