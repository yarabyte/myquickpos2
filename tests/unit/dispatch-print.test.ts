import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/print", () => ({
  ackPrintJobAction: vi.fn(async () => ({ ok: true })),
  failPrintJobAction: vi.fn(async () => ({ ok: true })),
}));

vi.mock("@/lib/print-agent-client", () => ({
  loadPrintAgentToken: vi.fn(),
  sendPrintInstruction: vi.fn(),
}));

import { ackPrintJobAction, failPrintJobAction } from "@/app/actions/print";
import { dispatchPrint } from "@/lib/dispatch-print";
import {
  loadPrintAgentToken,
  sendPrintInstruction,
} from "@/lib/print-agent-client";
import { PrintJobKind } from "@/server/domain/print-payload";

const instruction = {
  printJobId: "job-1",
  kind: PrintJobKind.RECEIPT,
  openDrawer: true,
  payload: {
    restaurantName: "X",
    fiscalNumber: 1,
    lines: [],
    totalHt: 0,
    totalVat: 0,
    totalTtc: 0,
    payments: [],
  },
};

describe("dispatchPrint", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("skipped sans instruction", async () => {
    expect(await dispatchPrint(null)).toBe("skipped");
  });

  it("no_token si IndexedDB sans jeton", async () => {
    vi.mocked(loadPrintAgentToken).mockResolvedValue(null);
    expect(await dispatchPrint(instruction)).toBe("no_token");
    expect(failPrintJobAction).toHaveBeenCalledWith({ printJobId: "job-1" });
  });

  it("printed + ack si agent OK", async () => {
    vi.mocked(loadPrintAgentToken).mockResolvedValue("tok");
    vi.mocked(sendPrintInstruction).mockResolvedValue({ ok: true });
    expect(await dispatchPrint(instruction)).toBe("printed");
    expect(ackPrintJobAction).toHaveBeenCalledWith({ printJobId: "job-1" });
  });

  it("agent_down si envoi échoue", async () => {
    vi.mocked(loadPrintAgentToken).mockResolvedValue("tok");
    vi.mocked(sendPrintInstruction).mockResolvedValue({
      ok: false,
      reason: "CONNECT_FAILED",
    });
    expect(await dispatchPrint(instruction)).toBe("agent_down");
    expect(failPrintJobAction).toHaveBeenCalled();
  });
});
