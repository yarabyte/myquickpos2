import type { Money } from "@/lib/money";

/** UI floor status (may include AT_CASHIER derived from open orders). */
export type TableStatus = "FREE" | "OCCUPIED" | "AT_CASHIER" | "BILL_REQUESTED";

export type OrderLineStatus = "DRAFT" | "SENT" | "VOIDED";

export type PaymentMethodCode =
  "CASH" | "ORANGE_MONEY" | "MTN_MOMO" | "CARD" | "COMPANY_ACCOUNT";

export type PaymentDraft = {
  method: PaymentMethodCode;
  amount: Money;
  reference?: string;
};

export type PosProduct = {
  id: string;
  categoryId: string;
  name: string;
  priceTtc: Money;
  isAvailable: boolean;
  kind: "STANDARD" | "BUFFET";
};

export type PosCategory = {
  id: string;
  name: string;
  sortOrder: number;
};

export type PosTable = {
  id: string;
  number: number;
  seats: number;
  status: TableStatus;
  zoneId: string;
  zoneName: string;
};

export type PosOrderLine = {
  id: string;
  productId?: string;
  qty: number;
  name: string;
  unitPrice: Money;
  lineTotal: Money;
  options?: string[];
  comment?: string | null;
  status: OrderLineStatus;
};

export type PosOrderCustomer = {
  id: string;
  customerNumber: string | null;
  firstName: string | null;
  lastName: string | null;
};

export type PosOrder = {
  id: string;
  tableId: string | null;
  tableNumber?: number;
  status: "OPEN" | "SENT" | "PAID" | "VOID";
  version: number;
  covers?: number;
  lines: PosOrderLine[];
  totalTtc: Money;
  outlet?: "SALLE" | "BAR";
  waiterName?: string;
  customerId?: string | null;
  customer?: PosOrderCustomer | null;
  companyId?: string | null;
  companyName?: string;
  partyLabel?: string | null;
  billRequested?: boolean;
  /** Order lives on the cashier relay until /api/sync replays it. */
  hub?: boolean;
};

export type CashSessionView = {
  id: string;
  openingFloat: Money;
  openedAt: string;
  /** Sum of ticket totals collected since session open. */
  totalCollected: Money;
  /** Expected cash drawer: opening float + CASH payments. */
  cashBalance: Money;
};

export type CaisseOrderSummary = {
  id: string;
  label: string;
  totalTtc: Money;
  status: PosOrder["status"];
  tableId?: string | null;
  billRequested?: boolean;
};

export type ActionOk<T extends object = Record<string, never>> = {
  ok: true;
} & T;
export type ActionFail = { ok: false; reason: string };

export function isActionOk<T extends object>(
  result: ActionOk<T> | ActionFail,
): result is ActionOk<T> {
  return result.ok === true;
}
