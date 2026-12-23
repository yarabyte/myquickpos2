import { describe, expect, it } from "vitest";
import {
  assembleAdditionPayload,
  assembleReportZPayload,
  assembleTicketPayload,
  assembleVoucherTicketPayload,
  additionTableLabel,
  paymentsIncludeCash,
  ticketPayloadSchema,
} from "@/server/domain/print-payload";

describe("print-payload", () => {
  const branding = {
    restaurantName: "Buffet Douala",
    legalName: "Buffet Douala SARL",
    niu: "M0123",
    address: "Akwa",
    receiptFooter: "Merci",
  };

  it("assemble un ticket avec lignes non voidées et branding", () => {
    const payload = assembleTicketPayload({
      branding,
      fiscalNumber: 42,
      lines: [
        { qty: 2, name: "Buffet", unitPrice: 6000 },
        { qty: 1, name: "Annulé", unitPrice: 1000, status: "VOIDED" },
      ],
      totalHt: 10_000,
      totalVat: 2000,
      totalTtc: 12_000,
      payments: [{ method: "CASH", amount: 12_000 }],
      customerNumber: "MQ-1",
      customerName: "Christiane KAMPE",
      loyaltyPoints: 2,
      waiterFirstName: "Marie",
      cashierLastName: "Ngo",
      qrUrl: "https://example.com/c",
      loyaltyHint: "Fidélité +1",
    });

    expect(payload.lines).toHaveLength(1);
    expect(payload.lines[0]?.total).toBe(12_000);
    expect(payload.restaurantName).toBe("Buffet Douala");
    expect(payload.legalName).toBe("Buffet Douala SARL");
    expect(payload.qrUrl).toBe("https://example.com/c");
    expect(payload.customerName).toBe("Christiane KAMPE");
    expect(payload.loyaltyPoints).toBe(2);
    expect(payload.waiterFirstName).toBe("Marie");
    expect(payload.cashierLastName).toBe("Ngo");
    expect(payload.duplicate).toBeUndefined();
    expect(ticketPayloadSchema.safeParse(payload).success).toBe(true);
  });

  it("conserve 0 point fidélité sur le ticket", () => {
    const payload = assembleTicketPayload({
      branding: { restaurantName: "X" },
      fiscalNumber: 1,
      lines: [{ qty: 1, name: "A", unitPrice: 100 }],
      totalHt: 84,
      totalVat: 16,
      totalTtc: 100,
      payments: [{ method: "CASH", amount: 100 }],
      customerName: "Ada",
      loyaltyPoints: 0,
    });
    expect(payload.loyaltyPoints).toBe(0);
  });

  it("marque DUPLICATA via duplicate", () => {
    const payload = assembleTicketPayload({
      branding: { restaurantName: "X" },
      fiscalNumber: 1,
      lines: [{ qty: 1, name: "A", unitPrice: 100 }],
      totalHt: 84,
      totalVat: 16,
      totalTtc: 100,
      payments: [{ method: "CARD", amount: 100, reference: "CB1" }],
      duplicate: true,
    });
    expect(payload.duplicate).toBe(true);
  });

  it("assemble bons prépayés avec tokens masqués", () => {
    const payload = assembleVoucherTicketPayload({
      branding,
      fiscalNumber: 7,
      productName: "Bon buffet",
      quantity: 2,
      unitPrice: 5000,
      totalTtc: 10_000,
      totalHt: 8400,
      totalVat: 1600,
      voucherTokens: ["abcdefghijklmnop"],
    });
    expect(payload.lines.some((l) => l.name.includes("…"))).toBe(true);
    expect(payload.totalTtc).toBe(10_000);
  });

  it("assemble rapport Z", () => {
    const z = assembleReportZPayload({
      branding,
      sessionId: "sess-1",
      openedAt: "2026-01-01T08:00:00.000Z",
      closedAt: "2026-01-01T22:00:00.000Z",
      openingFloat: 50_000,
      ticketCount: 3,
      totalTtc: 30_000,
      discountTotal: 0,
      voidLineCount: 1,
      byMethod: { CASH: 20_000, CARD: 10_000 },
      expectedCash: 70_000,
      countedCash: 70_000,
      variance: 0,
    });
    expect(z.ticketCount).toBe(3);
    expect(z.byMethod.CASH).toBe(20_000);
    expect(z.byMethod.ORANGE_MONEY).toBe(0);
    expect(z.niu).toBe("M0123");
    expect(z.address).toBe("Akwa");
    expect(z.footer).toBeUndefined();
  });

  it("détecte les espèces dans les paiements", () => {
    expect(paymentsIncludeCash([{ method: "CASH" }])).toBe(true);
    expect(paymentsIncludeCash([{ method: "CARD" }])).toBe(false);
  });

  it("attache le logo data URL au ticket", () => {
    const payload = assembleTicketPayload({
      branding,
      fiscalNumber: 2,
      lines: [{ qty: 1, name: "Buffet", unitPrice: 5000 }],
      totalHt: 4200,
      totalVat: 800,
      totalTtc: 5000,
      payments: [{ method: "CASH", amount: 5000 }],
      logoDataUrl:
        "data:image/webp;base64,UklGRhYAAABXRUJQVlA4TAoAAAAvAAAAAAfQ//73v/+BiQA=",
    });
    expect(payload.logoDataUrl).toMatch(/^data:image\/webp;base64,/);
  });

  it("assemble une addition sans numéro fiscal ni paiements", () => {
    const payload = assembleAdditionPayload({
      branding,
      tableLabel: "Table 1 · Groupe 2",
      lines: [
        { qty: 2, name: "Buffet", unitPrice: 6000 },
        { qty: 1, name: "Annulé", unitPrice: 1000, status: "VOIDED" },
      ],
      totalHt: 10_000,
      totalVat: 2_000,
      totalTtc: 12_000,
      customerNumber: "MQ-1",
      customerName: "Christiane KAMPE",
      waiterFirstName: "Marie",
    });

    expect(payload.addition).toBe(true);
    expect(payload.fiscalNumber).toBeUndefined();
    expect(payload.payments).toEqual([]);
    expect(payload.tableLabel).toBe("Table 1 · Groupe 2");
    expect(payload.lines).toHaveLength(1);
    expect(payload.customerName).toBe("Christiane KAMPE");
    expect(payload.duplicate).toBeUndefined();
    expect(ticketPayloadSchema.safeParse(payload).success).toBe(true);
  });

  it("refuse un ticket fiscal sans numéro et une addition avec numéro", () => {
    expect(
      ticketPayloadSchema.safeParse({
        restaurantName: "X",
        lines: [],
        totalHt: 0,
        totalVat: 0,
        totalTtc: 0,
        payments: [],
      }).success,
    ).toBe(false);
    expect(
      ticketPayloadSchema.safeParse({
        restaurantName: "X",
        addition: true,
        fiscalNumber: 9,
        tableLabel: "Table 1",
        lines: [],
        totalHt: 0,
        totalVat: 0,
        totalTtc: 0,
        payments: [],
      }).success,
    ).toBe(false);
  });

  it("compose le libellé table, groupe ou comptoir", () => {
    expect(additionTableLabel({ tableNumber: 4 })).toBe("Table 4");
    expect(additionTableLabel({ tableNumber: 4, partyLabel: "Groupe 2" })).toBe(
      "Table 4 · Groupe 2",
    );
    expect(additionTableLabel({})).toBe("Comptoir");
    expect(additionTableLabel({ barAccountName: "Jean" })).toBe("Jean");
  });
});
