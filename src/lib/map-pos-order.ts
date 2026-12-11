import type { Order, OrderLine, Product, Table } from "@prisma/client";
import type { Money } from "@/lib/money";
import { mapOrderToTotals } from "@/server/services/orders";
import type { PosOrder, PosOrderLine } from "@/types/pos-ui";

type OrderWithDetails = Order & {
  lines: Array<
    OrderLine & {
      product: Pick<Product, "id" | "name">;
    }
  >;
  discounts: Array<{
    scope: "LINE" | "ORDER";
    orderLineId: string | null;
    type: "PERCENT" | "AMOUNT";
    value: number;
  }>;
  table: Pick<Table, "id" | "number" | "zoneId" | "status"> | null;
};

function optionLabels(options: unknown): string[] {
  if (!Array.isArray(options)) return [];
  return options
    .map((item) => {
      if (
        typeof item === "object" &&
        item !== null &&
        "name" in item &&
        typeof item.name === "string"
      ) {
        return item.name;
      }
      return null;
    })
    .filter((name): name is string => name !== null);
}

function mapLine(line: OrderWithDetails["lines"][number]): PosOrderLine {
  const lineTotal = (line.qty * line.unitPrice) as Money;
  const mapped: PosOrderLine = {
    id: line.id,
    productId: line.productId,
    qty: line.qty,
    name: line.product.name,
    unitPrice: line.unitPrice,
    lineTotal,
    status: line.status,
  };
  const opts = optionLabels(line.options);
  if (opts.length > 0) {
    mapped.options = opts;
  }
  if (line.comment) {
    mapped.comment = line.comment;
  }
  return mapped;
}

export function mapToPosOrder(
  order: OrderWithDetails,
  extras?: { waiterName?: string; version?: number },
): PosOrder {
  const totals = mapOrderToTotals(order);
  const mapped: PosOrder = {
    id: order.id,
    tableId: order.tableId,
    status: order.status,
    covers: order.covers,
    outlet: order.outlet,
    lines: order.lines.map(mapLine),
    totalTtc: totals.totalTtc,
    version: extras?.version ?? order.version,
  };
  if (order.table?.number !== undefined) {
    mapped.tableNumber = order.table.number;
  }
  if (extras?.waiterName) {
    mapped.waiterName = extras.waiterName;
  }
  return mapped;
}
