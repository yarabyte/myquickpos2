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

  it("rend un rapport Z structure", () => {
    const buf = renderReportZ({
      restaurantName: "O Jamila",
      legalName: "O Jamila SARL",
      sessionId: "cmxyzap6q000e16015ahrydac",
      openedAt: "2026-12-22T17:04:00.000Z",
      closedAt: "2026-12-22T18:01:00.000Z",
      openedByName: "Awa Ngo",
      closedByName: "Paul Mbarga",
      openingFloat: 50000,
      ticketCount: 5,
      totalHt: 21384,
      totalVat: 4116,
      totalTtc: 25500,
      discountTotal: 0,
      voidLineCount: 1,
      byMethod: { CASH: 25500 },
      expectedCash: 75500,
      countedCash: 75500,
      variance: 0,
      footer: "Merci de votre visite",
    });
    const text = buf.toString("utf8");
    expect(text).toContain("RAPPORT Z");
    expect(text).toContain("22/12/2026 18:04");
    expect(text).toContain("hrydac");
    expect(text).toContain("Especes");
    expect(text).toContain("Annulations");
    expect(text).toContain("Document interne");
    expect(text).not.toContain("Merci de votre visite");
    expect(text).not.toContain("CASH");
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

  it("rend une addition sans numéro fiscal ni paiements", () => {
    const buf = renderTicket({
      restaurantName: "Test",
      addition: true,
      tableLabel: "Table 2",
      lines: [{ qty: 1, name: "Buffet", unitPrice: 6000, total: 6000 }],
      totalHt: 5000,
      totalVat: 1000,
      totalTtc: 6000,
      payments: [{ method: "CASH", amount: 6000 }],
    });
    const text = buf.toString("latin1");
    expect(text).toContain("ADDITION");
    expect(text).toContain("A regler");
    expect(text).toContain("Table 2");
    expect(text).not.toContain("Ticket #");
    expect(text).not.toContain("CASH");
  });
});
