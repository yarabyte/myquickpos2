import type {
  OrderOutlet,
  OrderStatus,
  Prisma,
  PrismaClient,
} from "@prisma/client";
import { audit } from "@/lib/audit";
import { sumMoney } from "@/lib/money";
import {
  canTransition,
  ORDER_STATUS,
  type OrderStatus as DomainOrderStatus,
} from "@/server/domain/order-fsm";
import { orderHasActiveLines } from "@/server/domain/order-lines";
import { computeOrderTotals } from "@/server/domain/order-totals";
import {
  assignMissingPartyLabels,
  nextPartyLabel,
} from "@/server/domain/party-label";
import { posEvents } from "@/server/services/pos-events";

export type LineOptionSnapshot = {
  id: string;
  name: string;
  priceDeltaTtc: number;
};

const orderWithDetailsInclude = {
  lines: {
    orderBy: { createdAt: "asc" as const },
    include: { product: { select: { id: true, name: true } } },
  },
  discounts: true,
  table: {
    select: { id: true, number: true, zoneId: true, status: true },
  },
  company: {
    select: { id: true, legalName: true },
  },
  customer: {
    select: {
      id: true,
      customerNumber: true,
      firstName: true,
      lastName: true,
    },
  },
} satisfies Prisma.OrderInclude;

function publishOrder(orderId: string, status: OrderStatus) {
  posEvents.publish({
    type: "order.updated",
    payload: { orderId, status },
  });
}

function assertCanAct(
  status: OrderStatus,
  action: Parameters<typeof canTransition>[1],
) {
  if (!canTransition(status as DomainOrderStatus, action)) {
    throw new Error("INVALID_TRANSITION");
  }
}

async function bumpOrderVersion(
  tx: Prisma.TransactionClient,
  orderId: string,
  expectedVersion: number,
  extra?: Prisma.OrderUpdateInput,
) {
  const updated = await tx.order.updateMany({
    where: { id: orderId, version: expectedVersion },
    data: {
      version: { increment: 1 },
      ...extra,
    },
  });
  if (updated.count === 0) {
    throw new Error("VERSION_CONFLICT");
  }
}

async function resolveUnitPrice(
  tx: Prisma.TransactionClient,
  productId: string,
  optionIds: string[] | undefined,
): Promise<{
  unitPrice: number;
  vatRateBp: number;
  options: LineOptionSnapshot[];
}> {
  const product = await tx.product.findFirst({
    where: { id: productId, deletedAt: null, isAvailable: true },
  });
  if (!product) {
    throw new Error("PRODUCT_NOT_FOUND");
  }
  const ids = optionIds ?? [];
  const options =
    ids.length === 0
      ? []
      : await tx.productOption.findMany({
          where: {
            id: { in: ids },
            productId,
            deletedAt: null,
          },
        });
  if (options.length !== ids.length) {
    throw new Error("INVALID_OPTIONS");
  }
  const snapshots: LineOptionSnapshot[] = options.map((o) => ({
    id: o.id,
    name: o.name,
    priceDeltaTtc: o.priceDeltaTtc,
  }));
  const unitPrice =
    product.priceTtc + sumMoney(snapshots.map((s) => s.priceDeltaTtc));
  return {
    unitPrice,
    vatRateBp: product.vatRateBp,
    options: snapshots,
  };
}

async function syncTableAfterOrders(
  tx: Prisma.TransactionClient,
  tableId: string,
) {
  const siblings = await tx.order.findMany({
    where: {
      tableId,
      status: { in: ["OPEN", "SENT"] },
    },
    select: { billRequestedAt: true },
  });
  const status =
    siblings.length === 0
      ? "FREE"
      : siblings.every((sibling) => sibling.billRequestedAt != null)
        ? "BILL_REQUESTED"
        : "OCCUPIED";
  const table = await tx.table.update({
    where: { id: tableId },
    data: { status },
    select: { id: true, status: true },
  });
  posEvents.publish({
    type: "table.updated",
    payload: { tableId: table.id, status: table.status },
  });
}

async function closePartyIfEmpty(
  tx: Prisma.TransactionClient,
  orderId: string,
): Promise<boolean> {
  const order = await tx.order.findUnique({
    where: { id: orderId },
    include: { lines: { select: { status: true } } },
  });
  if (!order) return false;
  if (order.status !== "OPEN" && order.status !== "SENT") {
    return order.status === "VOID";
  }
  if (orderHasActiveLines(order.lines)) return false;

  await tx.order.update({
    where: { id: orderId },
    data: { status: "VOID", version: { increment: 1 } },
  });
  if (order.tableId) {
    await syncTableAfterOrders(tx, order.tableId);
  }
  publishOrder(orderId, "VOID");
  return true;
}

export async function openOrder(
  db: PrismaClient,
  input: {
    id: string;
    tableId?: string;
    outlet: OrderOutlet;
    covers: number;
    waiterId: string;
    barAccountName?: string;
    partyLabel?: string;
  },
) {
  return db.$transaction(async (tx) => {
    let partyLabel = input.partyLabel;
    if (input.tableId) {
      const table = await tx.table.findFirst({
        where: { id: input.tableId, deletedAt: null },
      });
      if (!table) {
        throw new Error("TABLE_NOT_FOUND");
      }
      if (!partyLabel) {
        const siblings = await tx.order.findMany({
          where: {
            tableId: input.tableId,
            status: { in: ["OPEN", "SENT"] },
          },
          select: { id: true, partyLabel: true, createdAt: true },
          orderBy: { createdAt: "asc" },
        });
        const missing = assignMissingPartyLabels(siblings);
        for (const [siblingId, label] of missing) {
          await tx.order.update({
            where: { id: siblingId },
            data: { partyLabel: label },
          });
        }
        const labels = siblings.map((s) => missing.get(s.id) ?? s.partyLabel);
        partyLabel = nextPartyLabel(labels);
      }
      await tx.table.update({
        where: { id: input.tableId },
        data: { status: "OCCUPIED" },
      });
      posEvents.publish({
        type: "table.updated",
        payload: { tableId: input.tableId, status: "OCCUPIED" },
      });
    }

    const data: Prisma.OrderCreateInput = {
      id: input.id,
      outlet: input.outlet,
      covers: input.covers,
      waiterId: input.waiterId,
      status: "OPEN",
      version: 1,
      ...(input.tableId ? { table: { connect: { id: input.tableId } } } : {}),
      ...(input.barAccountName !== undefined
        ? { barAccountName: input.barAccountName }
        : {}),
      ...(partyLabel !== undefined ? { partyLabel } : {}),
    };

    const order = await tx.order.create({
      data,
      include: orderWithDetailsInclude,
    });
    publishOrder(order.id, order.status);
    return order;
  });
}

export async function addOrderLine(
  db: PrismaClient,
  input: {
    orderId: string;
    productId: string;
    qty: number;
    optionIds?: string[];
    comment?: string;
    expectedVersion: number;
    /** Client-generated UUID for offline sync idempotence */
    id?: string;
    /** Snapshot unit price from device (authoritative if conflict rules allow) */
    unitPriceOverride?: number;
  },
) {
  if (!Number.isInteger(input.qty) || input.qty < 1) {
    throw new Error("INVALID_QTY");
  }

  return db.$transaction(async (tx) => {
    const order = await tx.order.findUnique({ where: { id: input.orderId } });
    if (!order) {
      throw new Error("NOT_FOUND");
    }
    assertCanAct(order.status, "addLine");

    const { unitPrice, vatRateBp, options } = await resolveUnitPrice(
      tx,
      input.productId,
      input.optionIds,
    );

    const line = await tx.orderLine.create({
      data: {
        ...(input.id ? { id: input.id } : {}),
        orderId: input.orderId,
        productId: input.productId,
        qty: input.qty,
        unitPrice: input.unitPriceOverride ?? unitPrice,
        vatRateBp,
        ...(options.length > 0 ? { options } : {}),
        comment: input.comment ?? null,
        status: "DRAFT",
      },
    });

    await bumpOrderVersion(tx, input.orderId, input.expectedVersion);
    publishOrder(order.id, order.status);
    return line;
  });
}

export async function updateLineQty(
  db: PrismaClient,
  input: {
    orderId: string;
    lineId: string;
    qty: number;
    expectedVersion: number;
  },
) {
  if (!Number.isInteger(input.qty) || input.qty < 1) {
    throw new Error("INVALID_QTY");
  }

  return db.$transaction(async (tx) => {
    const order = await tx.order.findUnique({ where: { id: input.orderId } });
    if (!order) {
      throw new Error("NOT_FOUND");
    }
    assertCanAct(order.status, "addLine");

    const line = await tx.orderLine.findFirst({
      where: {
        id: input.lineId,
        orderId: input.orderId,
        status: "DRAFT",
      },
    });
    if (!line) {
      throw new Error("LINE_NOT_EDITABLE");
    }

    const updated = await tx.orderLine.update({
      where: { id: input.lineId },
      data: { qty: input.qty },
    });
    await bumpOrderVersion(tx, input.orderId, input.expectedVersion);
    publishOrder(order.id, order.status);
    return updated;
  });
}

export async function removeDraftLine(
  db: PrismaClient,
  input: {
    orderId: string;
    lineId: string;
    expectedVersion: number;
  },
) {
  return db.$transaction(async (tx) => {
    const order = await tx.order.findUnique({ where: { id: input.orderId } });
    if (!order) {
      throw new Error("NOT_FOUND");
    }
    assertCanAct(order.status, "addLine");

    const line = await tx.orderLine.findFirst({
      where: {
        id: input.lineId,
        orderId: input.orderId,
        status: "DRAFT",
      },
    });
    if (!line) {
      throw new Error("LINE_NOT_EDITABLE");
    }

    await tx.orderLine.delete({ where: { id: input.lineId } });
    await bumpOrderVersion(tx, input.orderId, input.expectedVersion);
    const closed = await closePartyIfEmpty(tx, input.orderId);
    if (!closed) publishOrder(order.id, order.status);
    return { closed };
  });
}

export async function discardEmptyParty(
  db: PrismaClient,
  input: { orderId: string; expectedVersion: number },
) {
  return db.$transaction(async (tx) => {
    const order = await tx.order.findUnique({
      where: { id: input.orderId },
      include: { lines: { select: { status: true } } },
    });
    if (!order) {
      throw new Error("NOT_FOUND");
    }
    if (order.status === "VOID") {
      return { closed: true };
    }
    if (order.status !== "OPEN" && order.status !== "SENT") {
      throw new Error("INVALID_TRANSITION");
    }
    if (orderHasActiveLines(order.lines)) {
      throw new Error("PARTY_NOT_EMPTY");
    }
    await bumpOrderVersion(tx, input.orderId, input.expectedVersion);
    const closed = await closePartyIfEmpty(tx, input.orderId);
    return { closed };
  });
}

export async function sendOrder(
  db: PrismaClient,
  input: { orderId: string; expectedVersion: number },
) {
  return db.$transaction(async (tx) => {
    const order = await tx.order.findUnique({ where: { id: input.orderId } });
    if (!order) {
      throw new Error("NOT_FOUND");
    }
    assertCanAct(order.status, "send");

    const now = new Date();
    await tx.orderLine.updateMany({
      where: { orderId: input.orderId, status: "DRAFT" },
      data: { status: "SENT", sentAt: now },
    });

    await bumpOrderVersion(tx, input.orderId, input.expectedVersion, {
      status: ORDER_STATUS.SENT,
    });

    const updated = await tx.order.findUnique({
      where: { id: input.orderId },
      include: orderWithDetailsInclude,
    });
    if (updated) {
      publishOrder(updated.id, updated.status);
    }
    return updated;
  });
}

export async function requestBill(
  db: PrismaClient,
  input: { orderId: string },
) {
  return db.$transaction(async (tx) => {
    const order = await tx.order.findUnique({ where: { id: input.orderId } });
    if (!order) {
      throw new Error("NOT_FOUND");
    }
    assertCanAct(order.status, "requestBill");
    if (!order.tableId) {
      throw new Error("NO_TABLE");
    }

    const now = new Date();
    const updated = await tx.order.update({
      where: { id: order.id },
      data: { billRequestedAt: order.billRequestedAt ?? now },
      include: orderWithDetailsInclude,
    });

    const siblings = await tx.order.findMany({
      where: {
        tableId: order.tableId,
        status: { in: ["OPEN", "SENT"] },
      },
      select: { id: true, billRequestedAt: true },
    });
    const allRequested = siblings.every((s) => s.billRequestedAt != null);
    const tableStatus = allRequested ? "BILL_REQUESTED" : "OCCUPIED";

    await tx.table.update({
      where: { id: order.tableId },
      data: { status: tableStatus },
    });

    posEvents.publish({
      type: "bill.requested",
      payload: { orderId: order.id, tableId: order.tableId },
    });
    posEvents.publish({
      type: "table.updated",
      payload: { tableId: order.tableId, status: tableStatus },
    });
    publishOrder(updated.id, updated.status);

    return updated;
  });
}

export async function transferOrder(
  db: PrismaClient,
  input: { orderId: string; toTableId: string },
) {
  return db.$transaction(async (tx) => {
    const order = await tx.order.findUnique({ where: { id: input.orderId } });
    if (!order) {
      throw new Error("NOT_FOUND");
    }
    assertCanAct(order.status, "transfer");

    const target = await tx.table.findFirst({
      where: { id: input.toTableId, deletedAt: null },
    });
    if (!target) {
      throw new Error("TABLE_NOT_FOUND");
    }
    if (target.status !== "FREE" && target.id !== order.tableId) {
      throw new Error("TABLE_NOT_FREE");
    }

    const previousTableId = order.tableId;

    await tx.order.update({
      where: { id: input.orderId },
      data: {
        tableId: input.toTableId,
        version: { increment: 1 },
      },
    });

    await tx.table.update({
      where: { id: input.toTableId },
      data: { status: "OCCUPIED" },
    });
    posEvents.publish({
      type: "table.updated",
      payload: { tableId: input.toTableId, status: "OCCUPIED" },
    });

    if (previousTableId && previousTableId !== input.toTableId) {
      await syncTableAfterOrders(tx, previousTableId);
    }

    const updated = await tx.order.findUnique({
      where: { id: input.orderId },
      include: orderWithDetailsInclude,
    });
    if (updated) {
      publishOrder(updated.id, updated.status);
    }
    return updated;
  });
}

export async function mergeOrders(
  db: PrismaClient,
  input: { sourceOrderId: string; targetOrderId: string },
) {
  if (input.sourceOrderId === input.targetOrderId) {
    throw new Error("SAME_ORDER");
  }

  return db.$transaction(async (tx) => {
    const [source, target] = await Promise.all([
      tx.order.findUnique({ where: { id: input.sourceOrderId } }),
      tx.order.findUnique({ where: { id: input.targetOrderId } }),
    ]);
    if (!source || !target) {
      throw new Error("NOT_FOUND");
    }
    assertCanAct(source.status, "merge");
    assertCanAct(target.status, "merge");

    await tx.orderLine.updateMany({
      where: { orderId: input.sourceOrderId },
      data: { orderId: input.targetOrderId },
    });
    await tx.discount.updateMany({
      where: { orderId: input.sourceOrderId },
      data: { orderId: input.targetOrderId },
    });

    await tx.order.update({
      where: { id: input.sourceOrderId },
      data: { status: ORDER_STATUS.VOID, version: { increment: 1 } },
    });
    await tx.order.update({
      where: { id: input.targetOrderId },
      data: { version: { increment: 1 } },
    });

    if (source.tableId) {
      await syncTableAfterOrders(tx, source.tableId);
    }

    publishOrder(source.id, ORDER_STATUS.VOID);
    const updated = await tx.order.findUnique({
      where: { id: input.targetOrderId },
      include: orderWithDetailsInclude,
    });
    if (updated) {
      publishOrder(updated.id, updated.status);
    }
    return updated;
  });
}

export async function voidOrderLine(
  db: PrismaClient,
  input: {
    orderId: string;
    lineId: string;
    reason: string;
    managerId: string;
  },
) {
  return db
    .$transaction(async (tx) => {
      const order = await tx.order.findUnique({ where: { id: input.orderId } });
      if (!order) {
        throw new Error("NOT_FOUND");
      }
      assertCanAct(order.status, "void");

      const line = await tx.orderLine.findFirst({
        where: { id: input.lineId, orderId: input.orderId },
      });
      if (!line) {
        throw new Error("LINE_NOT_FOUND");
      }
      if (line.status === "VOIDED") {
        throw new Error("ALREADY_VOIDED");
      }
      if (line.status === "DRAFT") {
        throw new Error("LINE_NOT_SENT");
      }

      const updated = await tx.orderLine.update({
        where: { id: input.lineId },
        data: {
          status: "VOIDED",
          voidedBy: input.managerId,
          voidReason: input.reason,
        },
      });

      await tx.order.update({
        where: { id: input.orderId },
        data: { version: { increment: 1 } },
      });

      const closed = await closePartyIfEmpty(tx, input.orderId);
      if (!closed) publishOrder(order.id, order.status);
      return updated;
    })
    .then(async (updated) => {
      await audit({
        actorId: input.managerId,
        validatorId: input.managerId,
        action: "order.line_voided",
        entityType: "OrderLine",
        entityId: input.lineId,
        reason: input.reason,
        after: { orderId: input.orderId },
      });
      return updated;
    });
}

export async function getOrderWithDetails(
  db: PrismaClient,
  input: { orderId: string },
) {
  const order = await db.order.findUnique({
    where: { id: input.orderId },
    include: orderWithDetailsInclude,
  });
  if (!order) {
    throw new Error("NOT_FOUND");
  }
  return order;
}

export async function listOpenOrders(db: PrismaClient) {
  const orders = await db.order.findMany({
    where: { status: { in: ["OPEN", "SENT"] } },
    orderBy: { updatedAt: "desc" },
    include: orderWithDetailsInclude,
  });
  const waiterIds = [...new Set(orders.map((o) => o.waiterId))];
  const waiters =
    waiterIds.length === 0
      ? []
      : await db.user.findMany({
          where: { id: { in: waiterIds } },
          select: { id: true, firstName: true, lastName: true },
        });
  const waiterById = new Map(waiters.map((w) => [w.id, w]));
  return orders.map((order) => {
    const waiter = waiterById.get(order.waiterId);
    return {
      ...order,
      waiter: waiter
        ? {
            id: waiter.id,
            firstName: waiter.firstName,
            lastName: waiter.lastName,
          }
        : null,
    };
  });
}

export function mapOrderToTotals(order: {
  lines: Array<{
    id: string;
    qty: number;
    unitPrice: number;
    vatRateBp: number;
    status: string;
  }>;
  discounts: Array<{
    scope: "LINE" | "ORDER";
    orderLineId: string | null;
    type: "PERCENT" | "AMOUNT";
    value: number;
  }>;
}) {
  return computeOrderTotals({
    lines: order.lines.map((line) => ({
      id: line.id,
      qty: line.qty,
      unitPriceTtc: line.unitPrice,
      vatRateBp: line.vatRateBp,
      voided: line.status === "VOIDED",
    })),
    discounts: order.discounts.map((d) => ({
      scope: d.scope,
      ...(d.orderLineId ? { lineId: d.orderLineId } : {}),
      type: d.type,
      value: d.value,
    })),
  });
}

export async function attachCustomerToOrder(
  db: PrismaClient,
  input: {
    orderId: string;
    customerId: string;
    expectedVersion: number;
  },
) {
  return db.$transaction(async (tx) => {
    const order = await tx.order.findUnique({ where: { id: input.orderId } });
    if (!order) throw new Error("NOT_FOUND");
    if (order.status !== "OPEN" && order.status !== "SENT") {
      throw new Error("INVALID_TRANSITION");
    }
    const customer = await tx.customer.findFirst({
      where: { id: input.customerId, anonymizedAt: null, deletedAt: null },
    });
    if (!customer) throw new Error("CUSTOMER_NOT_FOUND");

    await tx.order.update({
      where: { id: input.orderId },
      data: { customerId: input.customerId },
    });
    await bumpOrderVersion(tx, input.orderId, input.expectedVersion);
    publishOrder(order.id, order.status);
    return {
      orderId: input.orderId,
      customerId: input.customerId,
      customer: {
        id: customer.id,
        customerNumber: customer.customerNumber,
        firstName: customer.firstName,
        lastName: customer.lastName,
      },
    };
  });
}

export async function detachCustomerFromOrder(
  db: PrismaClient,
  input: {
    orderId: string;
    expectedVersion: number;
  },
) {
  return db.$transaction(async (tx) => {
    const order = await tx.order.findUnique({ where: { id: input.orderId } });
    if (!order) throw new Error("NOT_FOUND");
    if (order.status !== "OPEN" && order.status !== "SENT") {
      throw new Error("INVALID_TRANSITION");
    }
    await tx.order.update({
      where: { id: input.orderId },
      data: { customerId: null },
    });
    await bumpOrderVersion(tx, input.orderId, input.expectedVersion);
    publishOrder(order.id, order.status);
    return { orderId: input.orderId };
  });
}

/**
 * Adds a buffet line at 0 XAF linked to a voucher token (redeemed at collect).
 */
export async function applyVoucherToOrder(
  db: PrismaClient,
  input: {
    orderId: string;
    publicToken: string;
    expectedVersion: number;
  },
) {
  const { claimPendingGiftForStaffRedeem, resolveVoucherPublic } =
    await import("@/server/services/vouchers");
  let resolved = await resolveVoucherPublic(db, input.publicToken);
  if (!resolved) throw new Error("VOUCHER_NOT_FOUND");
  if (resolved.status === "TRANSFER_PENDING") {
    await claimPendingGiftForStaffRedeem(db, resolved.id);
    resolved = await resolveVoucherPublic(db, input.publicToken);
    if (!resolved) throw new Error("VOUCHER_NOT_FOUND");
  }
  if (resolved.status !== "ACTIVE") {
    throw new Error(
      resolved.status === "EXPIRED"
        ? "VOUCHER_EXPIRED"
        : resolved.status === "REDEEMED"
          ? "VOUCHER_ALREADY_USED"
          : "VOUCHER_NOT_REDEEMABLE",
    );
  }

  const voucher = await db.voucher.findUniqueOrThrow({
    where: { id: resolved.id },
  });

  return db.$transaction(async (tx) => {
    const order = await tx.order.findUnique({ where: { id: input.orderId } });
    if (!order) throw new Error("NOT_FOUND");
    assertCanAct(order.status, "addLine");

    const lockedRows = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM "Voucher" WHERE id = ${voucher.id} FOR UPDATE
    `;
    if (!lockedRows[0]) throw new Error("VOUCHER_NOT_FOUND");
    const locked = await tx.voucher.findUniqueOrThrow({
      where: { id: voucher.id },
    });
    if (locked.status !== "ACTIVE") {
      throw new Error(
        locked.status === "REDEEMED"
          ? "VOUCHER_ALREADY_USED"
          : "VOUCHER_NOT_REDEEMABLE",
      );
    }

    const alreadyApplied = await tx.orderLine.findFirst({
      where: {
        status: { not: "VOIDED" },
        order: { status: { in: ["OPEN", "SENT"] } },
        options: {
          path: ["voucherPublicToken"],
          equals: locked.publicToken,
        },
      },
      select: { id: true },
    });
    if (alreadyApplied) {
      throw new Error("VOUCHER_ALREADY_APPLIED");
    }

    const product = await tx.product.findUniqueOrThrow({
      where: { id: voucher.productId },
    });

    const line = await tx.orderLine.create({
      data: {
        orderId: input.orderId,
        productId: product.id,
        qty: 1,
        unitPrice: 0,
        vatRateBp: product.vatRateBp,
        options: { voucherPublicToken: voucher.publicToken },
        comment: `Bon ${product.name}`,
        status: "DRAFT",
      },
    });
    await bumpOrderVersion(tx, input.orderId, input.expectedVersion);
    publishOrder(order.id, order.status);
    return {
      line,
      voucherPublicToken: voucher.publicToken,
      faceValue: resolved.faceValue,
    };
  });
}
