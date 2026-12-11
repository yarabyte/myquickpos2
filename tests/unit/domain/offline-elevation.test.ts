import { describe, expect, it } from "vitest";
import {
  isOfflineElevationAction,
  redactSyncPayload,
} from "@/server/domain/offline-elevation";
import {
  clearElevationPinVault,
  peekElevationPin,
  storeElevationPin,
  takeElevationPin,
} from "@/offline/elevation-pin-vault";

describe("offline-elevation", () => {
  it("reconnaît les actions sensibles", () => {
    expect(isOfflineElevationAction("order.voidLine")).toBe(true);
    expect(isOfflineElevationAction("discount.apply")).toBe(true);
    expect(isOfflineElevationAction("order.send")).toBe(false);
  });

  it("rédige le PIN dans les payloads", () => {
    expect(
      redactSyncPayload({
        orderId: "o1",
        managerPinProof: "1234",
        value: 10,
      }),
    ).toEqual({
      orderId: "o1",
      managerPinProof: "[REDACTED]",
      value: 10,
    });
  });
});

describe("elevation-pin-vault", () => {
  it("ne laisse pas le PIN après take", () => {
    clearElevationPinVault();
    storeElevationPin("op-1", "4242");
    expect(peekElevationPin("op-1")).toBe("4242");
    expect(takeElevationPin("op-1")).toBe("4242");
    expect(peekElevationPin("op-1")).toBeUndefined();
  });
});
