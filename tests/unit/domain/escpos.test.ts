import { describe, expect, it } from "vitest";
import {
  appendQr,
  openCashDrawer,
  renderReportZ,
  renderTicket,
} from "../../../apps/print-agent/src/escpos";

describe("escpos render", () => {
  it("rend un ticket avec init, DUPLICATA et coupe", () => {
    const buf = renderTicket({
      restaurantName: "Test",
      fiscalNumber: 1,
      lines: [{ qty: 1, name: "Buffet", unitPrice: 6000, total: 6000 }],
      totalHt: 5000,
      totalVat: 1000,
      totalTtc: 6000,
      payments: [{ method: "CASH", amount: 6000 }],
      duplicate: true,
      qrUrl: "https://example.com/c",
    });
    const text = buf.toString("latin1");
    expect(text).toContain("DUPLICATA");
    expect(text).toContain("Ticket #1");
    expect(buf[0]).toBe(0x1b);
    expect(buf[1]).toBe(0x40);
    // partial cut GS V 0
    expect(buf.includes(Buffer.from([0x1d, 0x56, 0x00]))).toBe(true);
    // QR command header GS ( k
    expect(buf.includes(Buffer.from([0x1d, 0x28, 0x6b]))).toBe(true);
  });

  it("rend un rapport Z", () => {
    const buf = renderReportZ({
      restaurantName: "Test",
      sessionId: "abc",
      openedAt: "2026-01-01",
      openingFloat: 0,
      ticketCount: 1,
      totalTtc: 1000,
      discountTotal: 0,
      voidLineCount: 0,
      byMethod: { CASH: 1000 },
      expectedCash: 1000,
      countedCash: 1000,
      variance: 0,
    });
    expect(buf.toString("latin1")).toContain("RAPPORT Z");
  });

  it("ouvre le tiroir via ESC p", () => {
    const drawer = openCashDrawer();
    expect([...drawer]).toEqual([0x1b, 0x70, 0x00, 0x19, 0xfa]);
  });

  it("appendQr écrit le store GS ( k", () => {
    const chunks: Uint8Array[] = [];
    const sink = {
      chunks,
      push: (...bytes: number[]) => {
        chunks.push(Uint8Array.from(bytes));
      },
      pushText: () => undefined,
    };
    appendQr(sink, "https://x.test/c");
    const flat = Buffer.concat(chunks.map((c) => Buffer.from(c)));
    expect(flat.includes(Buffer.from([0x1d, 0x28, 0x6b]))).toBe(true);
  });
});
