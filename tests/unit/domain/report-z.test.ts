import { describe, expect, it } from "vitest";
import {
  REPORT_Z_METHODS,
  cashCollectedFromReport,
  fillReportZMethods,
  formatDoualaDateTime,
  orderedReportZMethods,
  paymentMethodLabel,
  sessionRef,
} from "@/server/domain/report-z";

describe("rapport Z", () => {
  it("formate l’heure en Africa/Douala", () => {
    expect(formatDoualaDateTime("2026-12-13T08:00:00.000Z")).toBe(
      "13/12/2026 09:00",
    );
  });

  it("laisse une date illisible telle quelle", () => {
    expect(formatDoualaDateTime("pas-une-date")).toBe("pas-une-date");
  });

  it("raccourcit la référence de session", () => {
    expect(sessionRef("cmxyzap6q000e16015ahrydac")).toBe("hrydac");
    expect(sessionRef("sess-1")).toBe("sess-1");
  });

  it("traduit les modes de paiement", () => {
    expect(paymentMethodLabel("CASH")).toBe("Espèces");
    expect(paymentMethodLabel("ORANGE_MONEY")).toBe("Orange Money");
    expect(paymentMethodLabel("AUTRE")).toBe("AUTRE");
  });

  it("liste tous les modes, y compris à zéro", () => {
    const rows = orderedReportZMethods({ CASH: 25500, CARD: 0 });
    expect(rows.map((row) => row.method)).toEqual([...REPORT_Z_METHODS]);
    expect(rows[0]).toEqual({ method: "CASH", amount: 25500 });
    expect(rows.find((row) => row.method === "MTN_MOMO")?.amount).toBe(0);
  });

  it("calcule les espèces encaissées", () => {
    expect(cashCollectedFromReport({ CASH: 25500, CARD: 1000 })).toBe(25500);
    expect(cashCollectedFromReport({})).toBe(0);
  });

  it("conserve un mode inconnu après les modes connus", () => {
    const rows = orderedReportZMethods({ CASH: 100, CHEQUE: 50 });
    expect(rows.at(-1)).toEqual({ method: "CHEQUE", amount: 50 });
  });

  it("complète les modes absents à zéro", () => {
    expect(fillReportZMethods({ CASH: 10 }).CARD).toBe(0);
  });
});
