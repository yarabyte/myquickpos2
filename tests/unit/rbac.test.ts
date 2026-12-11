import { describe, expect, it } from "vitest";
import {
  Permission,
  Role,
  ROLE_PERMISSIONS,
  can,
  requirePermission,
  type AuthUser,
} from "@/lib/rbac";

function user(role: Role, overrides: Partial<AuthUser> = {}): AuthUser {
  return {
    id: "u1",
    role,
    isActive: true,
    ...overrides,
  };
}

describe("RBAC", () => {
  it("snapshot de la matrice par rôle", () => {
    const snapshot = Object.fromEntries(
      (Object.keys(Role) as Array<keyof typeof Role>).map((key) => {
        const role = Role[key];
        return [role, [...ROLE_PERMISSIONS[role]].sort()];
      }),
    );
    expect(snapshot).toMatchSnapshot();
  });

  it("ADMIN a settings.manage et user.manage", () => {
    expect(can(user(Role.ADMIN), Permission.SETTINGS_MANAGE)).toBe(true);
    expect(can(user(Role.ADMIN), Permission.USER_MANAGE)).toBe(true);
  });

  it("WAITER peut order.create mais pas discount.approve", () => {
    expect(can(user(Role.WAITER), Permission.ORDER_CREATE)).toBe(true);
    expect(can(user(Role.WAITER), Permission.DISCOUNT_APPROVE)).toBe(false);
  });

  it("CASHIER peut payment.collect mais pas settings.manage", () => {
    expect(can(user(Role.CASHIER), Permission.PAYMENT_COLLECT)).toBe(true);
    expect(can(user(Role.CASHIER), Permission.SETTINGS_MANAGE)).toBe(false);
  });

  it("MANAGER peut discount.approve et cash.close", () => {
    expect(can(user(Role.MANAGER), Permission.DISCOUNT_APPROVE)).toBe(true);
    expect(can(user(Role.MANAGER), Permission.CASH_CLOSE)).toBe(true);
  });

  it("CUSTOMER n'a que ses permissions client", () => {
    expect(can(user(Role.CUSTOMER), Permission.ORDER_CREATE)).toBe(false);
    expect(can(user(Role.CUSTOMER), Permission.STATS_VIEW)).toBe(false);
  });

  it("refuse un utilisateur inactif", () => {
    expect(
      can(user(Role.ADMIN, { isActive: false }), Permission.SETTINGS_MANAGE),
    ).toBe(false);
  });

  it("deny by default pour permission inconnue au rôle", () => {
    expect(can(user(Role.WAITER), Permission.CAMPAIGN_SEND)).toBe(false);
  });

  it("requirePermission lève FORBIDDEN", () => {
    expect(() =>
      requirePermission(user(Role.WAITER), Permission.SETTINGS_MANAGE),
    ).toThrow("FORBIDDEN");
    expect(() =>
      requirePermission(user(Role.ADMIN), Permission.SETTINGS_MANAGE),
    ).not.toThrow();
  });
});
