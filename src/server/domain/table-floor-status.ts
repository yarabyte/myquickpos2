/**
 * Floor display status derived from open orders (not only Prisma Table.status).
 * Used by the salle tablet to show FREE / OCCUPIED / AT_CASHIER / BILL_REQUESTED.
 */
export type FloorTableStatus =
  "FREE" | "OCCUPIED" | "AT_CASHIER" | "BILL_REQUESTED";

export type OpenOrderForFloor = {
  tableId: string | null;
  status: "OPEN" | "SENT" | string;
  /** True when this party requested the bill. */
  billRequested?: boolean;
};

/**
 * Derive UI status for one table from unpaid open orders + optional DB table status.
 * Priority with multiple parties: BILL_REQUESTED (all) > AT_CASHIER (any SENT) > OCCUPIED.
 */
export function floorStatusForTable(
  tableId: string,
  openOrders: readonly OpenOrderForFloor[],
  tableDbStatus?: "FREE" | "OCCUPIED" | "BILL_REQUESTED" | string,
): FloorTableStatus {
  const orders = openOrders.filter((o) => o.tableId === tableId);
  if (orders.length === 0) return "FREE";

  const allBillRequested = orders.every(
    (o) =>
      o.billRequested === true ||
      (tableDbStatus === "BILL_REQUESTED" && orders.length === 1),
  );
  if (allBillRequested) return "BILL_REQUESTED";

  if (orders.some((o) => o.status === "SENT")) return "AT_CASHIER";
  if (orders.some((o) => o.status === "OPEN")) return "OCCUPIED";
  return "FREE";
}

/**
 * Build a map tableId → floor status for all known tables.
 */
export function deriveFloorStatuses(
  tables: readonly {
    id: string;
    status?: "FREE" | "OCCUPIED" | "BILL_REQUESTED" | string;
  }[],
  openOrders: readonly OpenOrderForFloor[],
): Record<string, FloorTableStatus> {
  const result: Record<string, FloorTableStatus> = {};
  for (const table of tables) {
    result[table.id] = floorStatusForTable(table.id, openOrders, table.status);
  }
  return result;
}

/** Aggregate covers / articles / total for all open parties on a table. */
export function aggregateFloorSummary(
  tableId: string,
  openOrders: readonly {
    tableId: string | null;
    covers: number;
    totalTtc: number;
    articleCount: number;
  }[],
): {
  totalTtc: number;
  covers: number;
  articleCount: number;
  partyCount: number;
} | null {
  let totalTtc = 0;
  let covers = 0;
  let articleCount = 0;
  let partyCount = 0;
  for (const o of openOrders) {
    if (o.tableId !== tableId) continue;
    partyCount += 1;
    totalTtc += o.totalTtc;
    covers += o.covers;
    articleCount += o.articleCount;
  }
  return partyCount > 0 ? { totalTtc, covers, articleCount, partyCount } : null;
}
