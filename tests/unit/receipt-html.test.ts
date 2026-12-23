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

  it("rend un rapport Z lisible, sans pied de ticket client", () => {
    const html = buildPrintHtml({
      printJobId: "j3",
      kind: PrintJobKind.REPORT_Z,
      openDrawer: false,
      payload: {
        restaurantName: "O Jamila",
        legalName: "O Jamila SARL",
        niu: "M123",
        address: "Douala",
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
        footer: "Merci de votre visite visitez www.ojamila.com",
      },
    });
    expect(html).toContain("Rapport Z");
    expect(html).toContain("O Jamila SARL");
    expect(html).toContain("NIU M123");
    expect(html).toContain("22/12/2026 18:04");
    expect(html).toContain("22/12/2026 19:01");
    expect(html).toContain("hrydac");
    expect(html).not.toContain("cmxyzap6q000e16015ahrydac");
    expect(html).toContain("Awa Ngo");
    expect(html).toContain("Paul Mbarga");
    expect(html).toContain("Espèces");
    expect(html).not.toContain(">CASH<");
    expect(html).toContain("Orange Money");
    expect(html).toContain("Annulations");
    expect(html).toContain("25\u00a0500 XAF");
    expect(html).toContain("Document interne");
    expect(html).not.toContain("Merci de votre visite");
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
    expect(z).toContain("Document interne");
    expect(z).not.toContain("Fin");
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

  it("rend une addition sans numéro fiscal ni paiements", () => {
    const html = buildPrintHtml({
      printJobId: "j8",
      kind: PrintJobKind.ADDITION,
      openDrawer: false,
      payload: {
        restaurantName: "O Jamila",
        addition: true,
        tableLabel: "Table 3 · Groupe 1",
        lines: [{ qty: 1, name: "Buffet", unitPrice: 5000, total: 5000 }],
        totalHt: 4193,
        totalVat: 807,
        totalTtc: 5000,
        payments: [],
        customerName: "Ada",
      },
    });
    expect(html).toContain("ADDITION");
    expect(html).toContain("À régler");
    expect(html).toContain("Table 3 · Groupe 1");
    expect(html).toContain("Ada");
    expect(html).not.toContain("Ticket n°");
    expect(html).not.toContain("CASH");
  });
});
