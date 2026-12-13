import { fr } from "@/i18n/fr";

export const DEVICE_KINDS = ["TABLET", "POS", "MANAGER", "ADMIN"] as const;

export type AppDeviceKind = (typeof DEVICE_KINDS)[number];

export function isDeviceKind(value: string): value is AppDeviceKind {
  return (DEVICE_KINDS as readonly string[]).includes(value);
}

export function deviceKindLabel(kind: AppDeviceKind): string {
  switch (kind) {
    case "TABLET":
      return fr.devices.kindTablet;
    case "POS":
      return fr.devices.kindPos;
    case "MANAGER":
      return fr.devices.kindManager;
    case "ADMIN":
      return fr.devices.kindAdmin;
  }
}

export function isPrintableDeviceKind(kind: AppDeviceKind): boolean {
  return kind === "POS";
}
