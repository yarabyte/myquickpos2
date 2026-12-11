/** Actions that require manager elevation when synced from offline outbox. */
export const OFFLINE_ELEVATION_ACTIONS = [
  "order.voidLine",
  "discount.apply",
] as const;

export type OfflineElevationAction = (typeof OFFLINE_ELEVATION_ACTIONS)[number];

export function isOfflineElevationAction(
  action: string,
): action is OfflineElevationAction {
  return (OFFLINE_ELEVATION_ACTIONS as readonly string[]).includes(action);
}

/** Strip secrets before persisting sync payloads. */
export function redactSyncPayload(payload: unknown): unknown {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return payload;
  }
  const copy = { ...(payload as Record<string, unknown>) };
  if ("managerPinProof" in copy) {
    copy.managerPinProof = "[REDACTED]";
  }
  if ("managerPin" in copy) {
    copy.managerPin = "[REDACTED]";
  }
  return copy;
}
