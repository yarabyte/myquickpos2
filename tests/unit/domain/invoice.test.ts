import { describe, expect, it } from "vitest";
import {
  agingBuckets,
  canAcceptPayment,
  depositAmount,
  liveDepositPreview,
  finalInvoice,
  invoiceBalance,
  invoiceStatus,
  reminderSchedule,
  summarizeInvoiceDashboard,
} from "@/server/domain/invoice";

const due = new Date("2027-01-15T12:00:00.000Z");

describe("invoiceBalance", () => {
  it("soustrait paiements et avoirs", () => {
    expect(
      invoiceBalance(
        { totalTtc: 100_000 },
        [{ amount: 30_000 }, { amount: 20_000 }],
        [{ totalTtc: 10_000 }],
      ),
    ).toBe(40_000);
  });

  it("ne descend jamais sous zéro", () => {
    expect(invoiceBalance({ totalTtc: 10_000 }, [{ amount: 15_000 }])).toBe(0);
  });
});

describe("invoiceStatus", () => {
  it("reste ISSUED sans paiement avant échéance", () => {
    expect(
      invoiceStatus(
        { totalTtc: 50_000, dueDate: due, status: "ISSUED" },
        [],
        [],
        new Date("2027-01-10T12:00:00.000Z"),
      ),
    ).toBe("ISSUED");
  });

  it("passe PARTIALLY_PAID après un versement", () => {
    expect(
      invoiceStatus(
        { totalTtc: 50_000, dueDate: due, status: "ISSUED" },
        [{ amount: 10_000 }],
        [],
        new Date("2027-01-10T12:00:00.000Z"),
      ),
    ).toBe("PARTIALLY_PAID");
  });

  it("passe PAID quand solde nul", () => {
    expect(
      invoiceStatus(
        { totalTtc: 50_000, dueDate: due, status: "ISSUED" },
        [{ amount: 50_000 }],
        [],
        new Date("2027-02-01T12:00:00.000Z"),
      ),
    ).toBe("PAID");
  });

  it("passe OVERDUE après échéance avec solde", () => {
    expect(
      invoiceStatus(
        { totalTtc: 50_000, dueDate: due, status: "ISSUED" },
        [{ amount: 5_000 }],
        [],
        new Date("2027-01-20T12:00:00.000Z"),
      ),
    ).toBe("OVERDUE");
  });

  it("conserve CANCELLED", () => {
    expect(
      invoiceStatus(
        { totalTtc: 50_000, dueDate: due, status: "CANCELLED" },
        [],
        [],
        new Date("2027-02-01T12:00:00.000Z"),
      ),
    ).toBe("CANCELLED");
  });
});

describe("depositAmount / finalInvoice", () => {
  it("calcule 30 % arrondi", () => {
    expect(depositAmount(100_000, 30)).toBe(30_000);
    expect(depositAmount(10_001, 30)).toBe(3000);
  });

  it("refuse un pourcentage hors bornes", () => {
    expect(() => depositAmount(1000, -1)).toThrow("INVALID_DEPOSIT_PCT");
    expect(() => depositAmount(1000, 101)).toThrow("INVALID_DEPOSIT_PCT");
  });

  it("déduit les acomptes du solde", () => {
    expect(finalInvoice(100_000, 30_000)).toBe(70_000);
    expect(finalInvoice(100_000, 100_000)).toBe(0);
  });

  it("calcule l’acompte en live pendant la saisie", () => {
    expect(liveDepositPreview("100000", "30")).toBe(30_000);
    expect(liveDepositPreview("100000", "30,5")).toBe(30_500);
    expect(liveDepositPreview("", "30")).toBeNull();
    expect(liveDepositPreview("100000", "101")).toBeNull();
  });
});

describe("agingBuckets", () => {
  const now = new Date("2027-03-20T12:00:00.000Z");

  it("classe current / 0-30 / 31-60 / >60", () => {
    const entries = agingBuckets(
      [
        {
          id: "current",
          companyId: "c1",
          totalTtc: 8_000,
          dueDate: new Date("2027-04-01T12:00:00.000Z"),
          status: "ISSUED",
          payments: [],
        },
        {
          id: "a",
          companyId: "c1",
          totalTtc: 10_000,
          dueDate: new Date("2027-03-10T12:00:00.000Z"),
          status: "ISSUED",
          payments: [],
        },
        {
          id: "b",
          companyId: "c1",
          totalTtc: 20_000,
          dueDate: new Date("2027-02-01T12:00:00.000Z"),
          status: "PARTIALLY_PAID",
          payments: [{ amount: 5_000 }],
        },
        {
          id: "c",
          companyId: "c2",
          totalTtc: 30_000,
          dueDate: new Date("2026-12-01T12:00:00.000Z"),
          status: "OVERDUE",
          payments: [],
        },
        {
          id: "paid",
          companyId: "c1",
          totalTtc: 5_000,
          dueDate: new Date("2027-01-01T12:00:00.000Z"),
          status: "PAID",
          payments: [{ amount: 5_000 }],
        },
      ],
      now,
    );
    expect(entries).toEqual([
      expect.objectContaining({
        invoiceId: "current",
        bucket: "current",
        balance: 8_000,
      }),
      expect.objectContaining({
        invoiceId: "a",
        bucket: "0-30",
        balance: 10_000,
      }),
      expect.objectContaining({
        invoiceId: "b",
        bucket: "31-60",
        balance: 15_000,
      }),
      expect.objectContaining({
        invoiceId: "c",
        bucket: ">60",
        balance: 30_000,
      }),
    ]);
  });
});

describe("reminderSchedule", () => {
  it("planifie J+0, J+7, J+15", () => {
    const dates = reminderSchedule(due, [0, 7, 15]);
    expect(dates.map((d) => d.toISOString())).toEqual([
      "2027-01-15T12:00:00.000Z",
      "2027-01-22T12:00:00.000Z",
      "2027-01-30T12:00:00.000Z",
    ]);
  });

  it("déduplique et trie les offsets", () => {
    const dates = reminderSchedule(due, [15, 0, 7, 0]);
    expect(dates).toHaveLength(3);
  });
});

describe("summarizeInvoiceDashboard", () => {
  it("agrège encours, en attente et impayés", () => {
    const summary = summarizeInvoiceDashboard(
      [
        {
          invoiceId: "1",
          companyId: "c",
          balance: 8_000,
          dueDate: due,
          bucket: "current",
        },
        {
          invoiceId: "2",
          companyId: "c",
          balance: 10_000,
          dueDate: due,
          bucket: "0-30",
        },
        {
          invoiceId: "3",
          companyId: "c",
          balance: 15_000,
          dueDate: due,
          bucket: "31-60",
        },
        {
          invoiceId: "4",
          companyId: "c",
          balance: 30_000,
          dueDate: due,
          bucket: ">60",
        },
      ],
      {
        current: 8_000,
        "0-30": 10_000,
        "31-60": 15_000,
        ">60": 30_000,
      },
    );
    expect(summary).toEqual({
      outstanding: 63_000,
      openCount: 4,
      pendingCount: 1,
      pendingAmount: 8_000,
      overdueCount: 3,
      overdueAmount: 55_000,
      aging: {
        current: 8_000,
        "0-30": 10_000,
        "31-60": 15_000,
        ">60": 30_000,
      },
    });
  });
});

describe("canAcceptPayment", () => {
  it("accepte un montant ≤ solde", () => {
    expect(
      canAcceptPayment(
        { totalTtc: 100_000, status: "ISSUED" },
        [{ amount: 40_000 }],
        60_000,
      ),
    ).toBe(true);
  });

  it("refuse trop-perçu et facture payée", () => {
    expect(
      canAcceptPayment(
        { totalTtc: 100_000, status: "ISSUED" },
        [{ amount: 40_000 }],
        60_001,
      ),
    ).toBe(false);
    expect(
      canAcceptPayment(
        { totalTtc: 100_000, status: "PAID" },
        [{ amount: 100_000 }],
        1,
      ),
    ).toBe(false);
  });
});
