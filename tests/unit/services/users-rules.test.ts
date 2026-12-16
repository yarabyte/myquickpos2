import { describe, expect, it } from "vitest";
import { Role } from "@/lib/rbac";
import {
  canAssignRole,
  isStaffRole,
  staffDeleteBlockReason,
} from "@/server/services/users";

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

describe("staffDeleteBlockReason", () => {
  it("autorise un admin à supprimer un serveur", () => {
    expect(
      staffDeleteBlockReason({
        actorId: "a1",
        actorRole: Role.ADMIN,
        targetId: "u1",
        targetRole: Role.WAITER,
        targetIsActive: true,
        otherActiveAdmins: 0,
      }),
    ).toBeNull();
  });

  it("refuse de se supprimer soi-même", () => {
    expect(
      staffDeleteBlockReason({
        actorId: "a1",
        actorRole: Role.ADMIN,
        targetId: "a1",
        targetRole: Role.ADMIN,
        targetIsActive: true,
        otherActiveAdmins: 1,
      }),
    ).toBe("CANNOT_DELETE_SELF");
  });

  it("refuse de supprimer le dernier admin actif", () => {
    expect(
      staffDeleteBlockReason({
        actorId: "a1",
        actorRole: Role.ADMIN,
        targetId: "a2",
        targetRole: Role.ADMIN,
        targetIsActive: true,
        otherActiveAdmins: 0,
      }),
    ).toBe("LAST_ADMIN");
  });

  it("autorise la suppression d’un admin inactif même s’il est le dernier", () => {
    expect(
      staffDeleteBlockReason({
        actorId: "a1",
        actorRole: Role.ADMIN,
        targetId: "a2",
        targetRole: Role.ADMIN,
        targetIsActive: false,
        otherActiveAdmins: 0,
      }),
    ).toBeNull();
  });

  it("refuse à un manager de supprimer un admin", () => {
    expect(
      staffDeleteBlockReason({
        actorId: "m1",
        actorRole: Role.MANAGER,
        targetId: "a2",
        targetRole: Role.ADMIN,
        targetIsActive: true,
        otherActiveAdmins: 2,
      }),
    ).toBe("FORBIDDEN_ROLE");
  });
});
