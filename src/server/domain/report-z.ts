import { fr } from "@/i18n/fr";

export const REPORT_Z_METHODS = [
  "CASH",
  "CARD",
  "ORANGE_MONEY",
  "MTN_MOMO",
  "VOUCHER",
  "LOYALTY",
  "COMPANY_ACCOUNT",
] as const;

export type ReportZMethod = (typeof REPORT_Z_METHODS)[number];

const METHOD_LABELS: Record<ReportZMethod, string> = {
  CASH: fr.dashboard.paymentMethodLabels.CASH,
  CARD: fr.dashboard.paymentMethodLabels.CARD,
  ORANGE_MONEY: fr.dashboard.paymentMethodLabels.ORANGE_MONEY,
  MTN_MOMO: fr.dashboard.paymentMethodLabels.MTN_MOMO,
  VOUCHER: fr.dashboard.paymentMethodLabels.VOUCHER,
  LOYALTY: fr.dashboard.paymentMethodLabels.LOYALTY,
  COMPANY_ACCOUNT: fr.dashboard.paymentMethodLabels.COMPANY_ACCOUNT,
};

function isReportZMethod(value: string): value is ReportZMethod {
  return (REPORT_Z_METHODS as readonly string[]).includes(value);
}

export function formatDoualaDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("fr-FR", {
    timeZone: "Africa/Douala",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

export function sessionRef(sessionId: string): string {
  return sessionId.length <= 8 ? sessionId : sessionId.slice(-6);
}

export function paymentMethodLabel(method: string): string {
  if (!isReportZMethod(method)) return method;
  switch (method) {
    case "CASH":
      return METHOD_LABELS.CASH;
    case "CARD":
      return METHOD_LABELS.CARD;
    case "ORANGE_MONEY":
      return METHOD_LABELS.ORANGE_MONEY;
    case "MTN_MOMO":
      return METHOD_LABELS.MTN_MOMO;
    case "VOUCHER":
      return METHOD_LABELS.VOUCHER;
    case "LOYALTY":
      return METHOD_LABELS.LOYALTY;
    case "COMPANY_ACCOUNT":
      return METHOD_LABELS.COMPANY_ACCOUNT;
  }
}

export function orderedReportZMethods(
  byMethod: Record<string, number>,
): Array<{ method: string; amount: number }> {
  const amounts = new Map(Object.entries(byMethod));
  const rows: Array<{ method: string; amount: number }> = [];
  for (const method of REPORT_Z_METHODS) {
    rows.push({ method, amount: amounts.get(method) ?? 0 });
    amounts.delete(method);
  }
  for (const [method, amount] of amounts) {
    rows.push({ method, amount });
  }
  return rows;
}

export function cashCollectedFromReport(
  byMethod: Record<string, number>,
): number {
  return new Map(Object.entries(byMethod)).get("CASH") ?? 0;
}

export function fillReportZMethods(
  byMethod: Record<string, number>,
): Record<string, number> {
  return Object.fromEntries(
    orderedReportZMethods(byMethod).map((row) => [row.method, row.amount]),
  );
}
