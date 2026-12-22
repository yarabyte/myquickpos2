import { describe, expect, it } from "vitest";
import { buildPrintHtml } from "@/server/domain/receipt-html";
import { PrintJobKind } from "@/server/domain/print-payload";

describe("buildPrintHtml", () => {
  it("échappe le HTML d’un ticket et affiche le total", () => {
    const html = buildPrintHtml({
      printJobId: "j1",
      kind: PrintJobKind.RECEIPT,
      openDrawer: false,
      payload: {
        restaurantName: "O <Jamila>",
        fiscalNumber: 12,
        lines: [{ qty: 2, name: "Buffet & co", unitPrice: 5000, total: 10000 }],
        totalHt: 8386,
        totalVat: 1614,
        totalTtc: 10000,
        payments: [{ method: "CASH", amount: 10000 }],
      },
    });

    expect(html).toContain("O &lt;Jamila&gt;");
    expect(html).toContain("Buffet &amp; co");
    expect(html).toContain("10\u00a0000 XAF");
    expect(html).not.toContain("<Jamila>");
  });

  it("marque un duplicata", () => {
    const html = buildPrintHtml({
      printJobId: "j2",
      kind: PrintJobKind.DUPLICATE,
      openDrawer: false,
      payload: {
        restaurantName: "O Jamila",
        fiscalNumber: 3,
        lines: [],
        totalHt: 0,
        totalVat: 0,
        totalTtc: 0,
        payments: [],
        duplicate: true,
      },
    });
    expect(html).toContain("DUPLICATA");
  });

  it("rend un rapport Z", () => {
    const html = buildPrintHtml({
      printJobId: "j3",
      kind: PrintJobKind.REPORT_Z,
      openDrawer: false,
      payload: {
        restaurantName: "O Jamila",
        sessionId: "sess-1",
        openedAt: "2026-12-13T08:00:00.000Z",
        openingFloat: 10000,
        ticketCount: 4,
        totalTtc: 25000,
        discountTotal: 0,
        voidLineCount: 0,
        byMethod: { CASH: 25000 },
        expectedCash: 35000,
      },
    });
    expect(html).toContain("Rapport Z");
    expect(html).toContain("25\u00a0000 XAF");
  });

  it("affiche les mentions fiscales et un écart négatif", () => {
    const html = buildPrintHtml({
      printJobId: "j4",
      kind: PrintJobKind.RECEIPT,
      openDrawer: false,
      payload: {
        restaurantName: "O Jamila",
        legalName: "SARL",
        niu: "M123",
        address: "Douala",
        fiscalNumber: 9,
        lines: [],
        totalHt: 0,
        totalVat: 0,
        totalTtc: 0,
        payments: [],
        customerNumber: "MQ-00001",
        customerName: "Christiane <KAMPE>",
        loyaltyPoints: 2,
        waiterFirstName: "Marie",
        cashierLastName: "Ngo",
        loyaltyHint: "1 buffet offert",
        footer: "Merci",
      },
    });
    expect(html).toContain("SARL");
    expect(html).toContain("NIU M123");
    expect(html).toContain("Client MQ-00001");
    expect(html).toContain("Christiane &lt;KAMPE&gt;");
    expect(html).toContain("Points");
    expect(html).toContain("2");
    expect(html).toContain("Serveuse");
    expect(html).toContain("Marie");
    expect(html).toContain("Caisse");
    expect(html).toContain("Ngo");

    const z = buildPrintHtml({
      printJobId: "j5",
      kind: PrintJobKind.REPORT_Z,
      openDrawer: false,
      payload: {
        restaurantName: "O Jamila",
        sessionId: "sess-2",
        openedAt: "2026-12-13T08:00:00.000Z",
        openingFloat: 0,
        ticketCount: 0,
        totalTtc: 0,
        discountTotal: 0,
        voidLineCount: 0,
        byMethod: {},
        expectedCash: 0,
        countedCash: 0,
        variance: -500,
        footer: "Fin",
      },
    });
    expect(z).toContain("-500");
    expect(z).toContain("Fin");
  });

  it("affiche le logo du ticket quand la data URL est sûre", () => {
    const html = buildPrintHtml({
      printJobId: "j6",
      kind: PrintJobKind.RECEIPT,
      openDrawer: false,
      payload: {
        restaurantName: "O Jamila",
        fiscalNumber: 1,
        lines: [],
        totalHt: 0,
        totalVat: 0,
        totalTtc: 0,
        payments: [],
        logoDataUrl:
          "data:image/webp;base64,UklGRhYAAABXRUJQVlA4TAoAAAAvAAAAAAfQ//73v/+BiQA=",
      },
    });
    expect(html).toContain('src="data:image/webp;base64,');
    expect(html).toContain('alt="O Jamila"');
  });

  it("ignore une data URL de logo non sûre", () => {
    const html = buildPrintHtml({
      printJobId: "j7",
      kind: PrintJobKind.RECEIPT,
      openDrawer: false,
      payload: {
        restaurantName: "O Jamila",
        fiscalNumber: 1,
        lines: [],
        totalHt: 0,
        totalVat: 0,
        totalTtc: 0,
        payments: [],
        logoDataUrl: "javascript:alert(1)",
      },
    });
    expect(html).not.toContain("<img");
    expect(html).not.toContain("javascript:");
  });
});
