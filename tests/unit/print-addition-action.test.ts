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

vi.mock("@/lib/db", () => ({
  prisma: {},
}));

vi.mock("@/server/services/print-jobs", () => ({
  printAddition: vi.fn(),
  reprintTicket: vi.fn(),
  ackPrintJob: vi.fn(),
  failPrintJob: vi.fn(),
}));

import { printAdditionAction } from "@/app/actions/print";
import { buildActionContext } from "@/lib/session";
import { printAddition } from "@/server/services/print-jobs";

describe("printAdditionAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("refuse sans session", async () => {
    vi.mocked(buildActionContext).mockResolvedValue(null);
    await expect(printAdditionAction({ orderId: "o1" })).rejects.toThrow(
      "UNAUTHORIZED",
    );
    expect(printAddition).not.toHaveBeenCalled();
  });

  it("refuse une serveuse", async () => {
    vi.mocked(buildActionContext).mockResolvedValue({
      user: { id: "w1", role: "WAITER", isActive: true },
      ip: "1.1.1.1",
      deviceId: null,
    });
    await expect(printAdditionAction({ orderId: "o1" })).rejects.toThrow(
      "FORBIDDEN",
    );
    expect(printAddition).not.toHaveBeenCalled();
  });

  it("refuse un champ inconnu", async () => {
    vi.mocked(buildActionContext).mockResolvedValue({
      user: { id: "c1", role: "CASHIER", isActive: true },
      ip: "1.1.1.1",
      deviceId: null,
    });
    await expect(
      printAdditionAction({ orderId: "o1", extra: true }),
    ).rejects.toThrow("BAD_REQUEST");
    expect(printAddition).not.toHaveBeenCalled();
  });

  it("imprime l’addition pour un caissier", async () => {
    vi.mocked(buildActionContext).mockResolvedValue({
      user: { id: "c1", role: "CASHIER", isActive: true },
      ip: "1.1.1.1",
      deviceId: "d1",
    });
    vi.mocked(printAddition).mockResolvedValue({
      printJobId: "job-1",
      kind: "ADDITION",
      openDrawer: false,
      payload: {
        restaurantName: "X",
        addition: true,
        tableLabel: "Table 1",
        lines: [],
        totalHt: 0,
        totalVat: 0,
        totalTtc: 5000,
        payments: [],
      },
    });

    const result = await printAdditionAction({ orderId: "o1" });
    expect(result.kind).toBe("ADDITION");
    expect(printAddition).toHaveBeenCalledWith(
      {},
      {
        orderId: "o1",
        actorId: "c1",
        deviceId: "d1",
        ip: "1.1.1.1",
      },
    );
  });
});
