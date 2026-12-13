import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/print", () => ({
  ackPrintJobAction: vi.fn(async () => ({ ok: true })),
  failPrintJobAction: vi.fn(async () => ({ ok: true })),
}));

vi.mock("@/lib/print-agent-client", () => ({
  loadPrintAgentToken: vi.fn(),
  sendPrintInstruction: vi.fn(),
}));

vi.mock("@/lib/browser-print", () => ({
  printInstructionInBrowser: vi.fn(),
}));

import { ackPrintJobAction, failPrintJobAction } from "@/app/actions/print";
import { printInstructionInBrowser } from "@/lib/browser-print";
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

  it("imprime via le navigateur si aucun jeton agent", async () => {
    vi.mocked(loadPrintAgentToken).mockResolvedValue(null);
    vi.mocked(printInstructionInBrowser).mockReturnValue(true);
    expect(await dispatchPrint(instruction)).toBe("printed_browser");
    expect(ackPrintJobAction).toHaveBeenCalledWith({ printJobId: "job-1" });
  });

  it("printed + ack si agent OK", async () => {
    vi.mocked(loadPrintAgentToken).mockResolvedValue("tok");
    vi.mocked(sendPrintInstruction).mockResolvedValue({ ok: true });
    expect(await dispatchPrint(instruction)).toBe("printed");
    expect(ackPrintJobAction).toHaveBeenCalledWith({ printJobId: "job-1" });
  });

  it("bascule vers le navigateur si l’agent est injoignable", async () => {
    vi.mocked(loadPrintAgentToken).mockResolvedValue("tok");
    vi.mocked(sendPrintInstruction).mockResolvedValue({
      ok: false,
      reason: "CONNECT_FAILED",
    });
    vi.mocked(printInstructionInBrowser).mockReturnValue(true);
    expect(await dispatchPrint(instruction)).toBe("printed_browser");
    expect(ackPrintJobAction).toHaveBeenCalled();
  });

  it("échoue seulement si navigateur et agent sont indisponibles", async () => {
    vi.mocked(loadPrintAgentToken).mockResolvedValue(null);
    vi.mocked(printInstructionInBrowser).mockReturnValue(false);
    expect(await dispatchPrint(instruction)).toBe("agent_down");
    expect(failPrintJobAction).toHaveBeenCalled();
  });
});
