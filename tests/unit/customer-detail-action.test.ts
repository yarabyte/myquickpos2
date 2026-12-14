import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({
  getEnv: () => ({
    OTP_PEPPER: "x".repeat(32),
    AUTH_SECRET: "y".repeat(32),
    APP_URL: "http://localhost:3000",
  }),
}));

vi.mock("@/lib/session", () => ({
  buildActionContext: vi.fn(),
}));

vi.mock("@/lib/audit", () => ({
  audit: vi.fn(),
}));

vi.mock("@/server/services/customers", async () => {
  const actual = await vi.importActual<
    typeof import("@/server/services/customers")
  >("@/server/services/customers");
  return {
    ...actual,
    getCustomerAdminDetail: vi.fn(),
  };
});

vi.mock("@/lib/db", () => ({
  prisma: {},
}));

vi.mock("@/server/services/whatsapp", () => ({
  QueuedWhatsAppSender: vi.fn(),
}));

import { getCustomerDetailAction } from "@/app/actions/customers";
import { buildActionContext } from "@/lib/session";
import { getCustomerAdminDetail } from "@/server/services/customers";

describe("getCustomerDetailAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("refuse sans session", async () => {
    vi.mocked(buildActionContext).mockResolvedValue(null);
    await expect(getCustomerDetailAction({ id: "c1" })).rejects.toThrow(
      "UNAUTHORIZED",
    );
    expect(getCustomerAdminDetail).not.toHaveBeenCalled();
  });

  it("refuse un rôle client", async () => {
    vi.mocked(buildActionContext).mockResolvedValue({
      user: { id: "u1", role: "CUSTOMER", isActive: true },
      ip: "1.1.1.1",
      deviceId: null,
    });
    await expect(getCustomerDetailAction({ id: "c1" })).rejects.toThrow(
      "FORBIDDEN",
    );
    expect(getCustomerAdminDetail).not.toHaveBeenCalled();
  });

  it("refuse un champ inconnu", async () => {
    vi.mocked(buildActionContext).mockResolvedValue({
      user: { id: "u1", role: "ADMIN", isActive: true },
      ip: "1.1.1.1",
      deviceId: null,
    });
    await expect(
      getCustomerDetailAction({ id: "c1", extra: true }),
    ).rejects.toThrow("BAD_REQUEST");
    expect(getCustomerAdminDetail).not.toHaveBeenCalled();
  });

  it("retourne la fiche pour un manager", async () => {
    vi.mocked(buildActionContext).mockResolvedValue({
      user: { id: "u1", role: "MANAGER", isActive: true },
      ip: "1.1.1.1",
      deviceId: "d1",
    });
    vi.mocked(getCustomerAdminDetail).mockResolvedValue({
      id: "c1",
    } as never);

    await expect(getCustomerDetailAction({ id: "c1" })).resolves.toEqual({
      ok: true,
      detail: { id: "c1" },
    });
    expect(getCustomerAdminDetail).toHaveBeenCalledWith({}, "c1");
  });

  it("retourne NOT_FOUND sans lever d’exception", async () => {
    vi.mocked(buildActionContext).mockResolvedValue({
      user: { id: "u1", role: "MANAGER", isActive: true },
      ip: "1.1.1.1",
      deviceId: null,
    });
    vi.mocked(getCustomerAdminDetail).mockRejectedValue(new Error("NOT_FOUND"));

    await expect(getCustomerDetailAction({ id: "missing" })).resolves.toEqual({
      ok: false,
      reason: "NOT_FOUND",
    });
  });
});
