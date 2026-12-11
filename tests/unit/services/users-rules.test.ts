import { describe, expect, it } from "vitest";
import { Role } from "@/lib/rbac";
import { canAssignRole, isStaffRole } from "@/server/services/users";

describe("canAssignRole / isStaffRole", () => {
  it("refuse CUSTOMER", () => {
    expect(isStaffRole("CUSTOMER")).toBe(false);
    expect(canAssignRole(Role.ADMIN, Role.CUSTOMER)).toBe(false);
  });

  it("admin peut assigner tous les rôles staff", () => {
    expect(canAssignRole(Role.ADMIN, Role.WAITER)).toBe(true);
    expect(canAssignRole(Role.ADMIN, Role.CASHIER)).toBe(true);
    expect(canAssignRole(Role.ADMIN, Role.MANAGER)).toBe(true);
    expect(canAssignRole(Role.ADMIN, Role.ADMIN)).toBe(true);
  });

  it("manager ne peut pas créer d’admin", () => {
    expect(canAssignRole(Role.MANAGER, Role.WAITER)).toBe(true);
    expect(canAssignRole(Role.MANAGER, Role.MANAGER)).toBe(true);
    expect(canAssignRole(Role.MANAGER, Role.ADMIN)).toBe(false);
  });

  it("caissier / serveuse ne gèrent pas les rôles", () => {
    expect(canAssignRole(Role.CASHIER, Role.WAITER)).toBe(false);
    expect(canAssignRole(Role.WAITER, Role.WAITER)).toBe(false);
  });
});
