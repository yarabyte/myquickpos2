import { describe, expect, it } from "vitest";
import {
  DEVICE_KINDS,
  deviceKindLabel,
  isDeviceKind,
  isPrintableDeviceKind,
} from "@/lib/device-kind";

describe("device kind", () => {
  it("accepte tablette, caisse, manager et admin", () => {
    expect(DEVICE_KINDS).toEqual(["TABLET", "POS", "MANAGER", "ADMIN"]);
    expect(isDeviceKind("ADMIN")).toBe(true);
    expect(isDeviceKind("MANAGER")).toBe(true);
    expect(isDeviceKind("WAITER")).toBe(false);
  });

  it("affiche les libellés français", () => {
    expect(deviceKindLabel("TABLET")).toBe("Tablette");
    expect(deviceKindLabel("POS")).toBe("Caisse");
    expect(deviceKindLabel("MANAGER")).toBe("Manager");
    expect(deviceKindLabel("ADMIN")).toBe("Admin");
  });

  it("réserve le jeton impression à la caisse", () => {
    expect(isPrintableDeviceKind("POS")).toBe(true);
    expect(isPrintableDeviceKind("TABLET")).toBe(false);
    expect(isPrintableDeviceKind("MANAGER")).toBe(false);
    expect(isPrintableDeviceKind("ADMIN")).toBe(false);
  });
});
