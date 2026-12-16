import type { PrismaClient } from "@prisma/client";
import { audit } from "@/lib/audit";
import {
  resolveLinePriceConflict,
  resolveTableConflict,
} from "@/offline/conflicts";
import type { SyncOpResult, SyncOperationInput } from "@/offline/sync-types";
import { redactSyncPayload } from "@/server/domain/offline-elevation";
import { closeSession, openSession } from "@/server/services/cash-session";
import { applyOrderDiscount } from "@/server/services/discounts";
import {
  addOrderLine,
  openOrder,
  sendOrder,
  voidOrderLine,
} from "@/server/services/orders";
import { collectPayment } from "@/server/services/payments";
import { verifyPinHash } from "@/server/services/pin";

async function alreadyProcessed(
  db: PrismaClient,
  id: string,
): Promise<boolean> {
  const existing = await db.syncOperation.findUnique({ where: { id } });
  return existing?.status === "APPLIED" || existing?.status === "DUPLICATE";
}

async function markSync(
  db: PrismaClient,
  input: {
    id: string;
    deviceId: string;
    userId?: string;
    type: string;
    payload: unknown;
    status: string;
    error?: string;
  },
) {
  const safePayload = redactSyncPayload(input.payload);
  await db.syncOperation.upsert({
    where: { id: input.id },
    create: {
      id: input.id,
      deviceId: input.deviceId,
      userId: input.userId ?? null,
      type: input.type,
      payload: safePayload as object,
      status: input.status,
      error: input.error ?? null,
      processedAt: new Date(),
    },
    update: {
      status: input.status,
      error: input.error ?? null,
      payload: safePayload as object,
      processedAt: new Date(),
    },
  });
}

type DeviceWithEph = {
  id: string;
  ephemeralManagerPinHash: string | null;
  ephemeralManagerPinExpiresAt: Date | null;
};

/** Manager/Admin PIN valid only if bound to this device (or ephemeral device PIN). */
async function assertManagerPin(
  db: PrismaClient,
  deviceId: string,
  pin: string,
): Promise<{ ok: true; managerId: string | null } | { ok: false }> {
  const device = (await db.device.findUnique({
    where: { id: deviceId },
  })) as DeviceWithEph | null;

  if (
    device?.ephemeralManagerPinHash &&
    device.ephemeralManagerPinExpiresAt &&
    device.ephemeralManagerPinExpiresAt.getTime() >= Date.now()
  ) {
    if (await verifyPinHash(pin, device.ephemeralManagerPinHash)) {
      return { ok: true, managerId: null };
    }
  }

  const bound = await db.deviceUser.findMany({
    where: { deviceId },
    include: {
      user: {
        select: {
          id: true,
          role: true,
          isActive: true,
          deletedAt: true,
          pinHash: true,
          lockedUntil: true,
        },
      },
    },
  });

  for (const link of bound) {
    const m = link.user;
    if (
      !m.pinHash ||
      !m.isActive ||
      m.deletedAt ||
      (m.role !== "MANAGER" && m.role !== "ADMIN")
    ) {
      continue;
    }
    if (m.lockedUntil && m.lockedUntil.getTime() > Date.now()) {
      continue;
    }
    if (await verifyPinHash(pin, m.pinHash)) {
      return { ok: true, managerId: m.id };
    }
  }
  return { ok: false };
}

async function assertUserOnDevice(
  db: PrismaClient,
  deviceId: string,
  userId: string,
): Promise<boolean> {
  const link = await db.deviceUser.findUnique({
    where: { deviceId_userId: { deviceId, userId } },
    include: {
      user: { select: { isActive: true, deletedAt: true } },
    },
  });
  return Boolean(link?.user.isActive && !link.user.deletedAt);
}

async function resolveActorOnDevice(
  db: PrismaClient,
  deviceId: string,
  userId: string | undefined,
): Promise<{ ok: true; userId: string } | { ok: false; reason: string }> {
  if (!userId) {
    return { ok: false, reason: "USER_REQUIRED" };
  }
  if (!(await assertUserOnDevice(db, deviceId, userId))) {
    return { ok: false, reason: "USER_NOT_ON_DEVICE" };
  }
  return { ok: true, userId };
}

export async function processSyncOperation(
  db: PrismaClient,
  op: SyncOperationInput,
  ctx: { deviceId: string },
): Promise<SyncOpResult> {
  if (op.deviceId !== ctx.deviceId) {
    return { id: op.id, status: "rejected", reason: "DEVICE_MISMATCH" };
  }

  if (await alreadyProcessed(db, op.id)) {
    return { id: op.id, status: "duplicate" };
  }

  const actor = await resolveActorOnDevice(db, op.deviceId, op.userId);
  if (!actor.ok) {
    await markSync(db, {
      id: op.id,
      deviceId: op.deviceId,
      type: op.type,
      payload: op.payload,
      status: "REJECTED",
      error: actor.reason,
      ...(op.userId ? { userId: op.userId } : {}),
    });
    return { id: op.id, status: "rejected", reason: actor.reason };
  }

  try {
    let fiscalNumber: number | undefined;

    switch (op.type) {
      case "order.create": {
        if (!(await assertUserOnDevice(db, op.deviceId, op.payload.waiterId))) {
          await markSync(db, {
            id: op.id,
            deviceId: op.deviceId,
            type: op.type,
            payload: op.payload,
            status: "REJECTED",
            error: "WAITER_NOT_ON_DEVICE",
            userId: actor.userId,
          });
          return {
            id: op.id,
            status: "rejected",
            reason: "WAITER_NOT_ON_DEVICE",
          };
        }

        if (op.payload.tableId) {
          const table = await db.table.findUnique({
            where: { id: op.payload.tableId },
          });
          const paid = await db.order.findFirst({
            where: {
              tableId: op.payload.tableId,
              status: "PAID",
              updatedAt: { gte: new Date(Date.now() - 5 * 60_000) },
            },
          });
          const decision = resolveTableConflict({
            localStatus: "OCCUPIED",
            serverStatus: table?.status ?? "FREE",
            serverHasPaidOrder: Boolean(paid) && table?.status === "FREE",
          });
          if (decision.outcome === "rejected") {
            await markSync(db, {
              id: op.id,
              deviceId: op.deviceId,
              type: op.type,
              payload: op.payload,
              status: "REJECTED",
              error: decision.reason,
              userId: actor.userId,
            });
            return { id: op.id, status: "rejected", reason: decision.reason };
          }
        }

        const existing = await db.order.findUnique({
          where: { id: op.payload.orderId },
        });
        if (!existing) {
          await openOrder(db, {
            id: op.payload.orderId,
            outlet: op.payload.outlet,
            covers: op.payload.covers,
            waiterId: op.payload.waiterId,
            ...(op.payload.tableId ? { tableId: op.payload.tableId } : {}),
            ...(op.payload.partyLabel
              ? { partyLabel: op.payload.partyLabel }
              : {}),
          });
        }
        break;
      }
      case "order.addLine": {
        const product = await db.product.findFirst({
          where: { id: op.payload.productId },
        });
        const decision = resolveLinePriceConflict({
          snapshotPrice: op.payload.unitPrice,
          catalogPrice: product?.priceTtc ?? null,
          snapshotAt: Date.parse(op.payload.snapshotAt),
          now: Date.now(),
          productExists: Boolean(product) && !product?.deletedAt,
          productAvailable: Boolean(product?.isAvailable),
        });
        if (decision.outcome === "rejected") {
          await markSync(db, {
            id: op.id,
            deviceId: op.deviceId,
            type: op.type,
            payload: op.payload,
            status: "REJECTED",
            error: decision.reason,
            userId: actor.userId,
          });
          return { id: op.id, status: "rejected", reason: decision.reason };
        }

        const order = await db.order.findUnique({
          where: { id: op.payload.orderId },
        });
        if (!order) {
          throw new Error("ORDER_NOT_FOUND");
        }

        const existingLine = await db.orderLine.findUnique({
          where: { id: op.payload.lineId },
        });
        if (!existingLine) {
          await addOrderLine(db, {
            id: op.payload.lineId,
            orderId: op.payload.orderId,
            productId: op.payload.productId,
            qty: op.payload.qty,
            unitPriceOverride: op.payload.unitPrice,
            expectedVersion: op.baseVersion ?? order.version,
            ...(op.payload.optionIds
              ? { optionIds: op.payload.optionIds }
              : {}),
            ...(op.payload.comment ? { comment: op.payload.comment } : {}),
          });
        }
        break;
      }
      case "order.send": {
        const order = await db.order.findUniqueOrThrow({
          where: { id: op.payload.orderId },
        });
        if (order.status === "OPEN" || order.status === "SENT") {
          await sendOrder(db, {
            orderId: op.payload.orderId,
            expectedVersion: op.baseVersion ?? order.version,
          });
        }
        break;
      }
      case "order.voidLine": {
        const pinOk = await assertManagerPin(
          db,
          op.deviceId,
          op.payload.managerPinProof,
        );
        if (!pinOk.ok) {
          await markSync(db, {
            id: op.id,
            deviceId: op.deviceId,
            type: op.type,
            payload: op.payload,
            status: "REJECTED",
            error: "MANAGER_PIN_INVALID",
            userId: actor.userId,
          });
          await audit(
            {
              actorId: actor.userId,
              deviceId: op.deviceId,
              action: "sync.order.voidLine_denied",
              entityType: "Order",
              entityId: op.payload.orderId,
              reason: "MANAGER_PIN_INVALID",
            },
            db,
          );
          return {
            id: op.id,
            status: "rejected",
            reason: "MANAGER_PIN_INVALID",
          };
        }

        await voidOrderLine(db, {
          orderId: op.payload.orderId,
          lineId: op.payload.lineId,
          reason: op.payload.reason,
          managerId: pinOk.managerId ?? actor.userId,
        });
        break;
      }
      case "discount.apply": {
        const pinOk = await assertManagerPin(
          db,
          op.deviceId,
          op.payload.managerPinProof,
        );
        if (!pinOk.ok) {
          await markSync(db, {
            id: op.id,
            deviceId: op.deviceId,
            type: op.type,
            payload: op.payload,
            status: "REJECTED",
            error: "MANAGER_PIN_INVALID",
            userId: actor.userId,
          });
          return {
            id: op.id,
            status: "rejected",
            reason: "MANAGER_PIN_INVALID",
          };
        }

        await applyOrderDiscount(db, {
          orderId: op.payload.orderId,
          scope: op.payload.scope,
          type: op.payload.type,
          value: op.payload.value,
          actorId: actor.userId,
          approvedBy: pinOk.managerId ?? actor.userId,
          ...(op.payload.lineId ? { orderLineId: op.payload.lineId } : {}),
          deviceId: op.deviceId,
        });
        break;
      }
      case "payment.collect": {
        const result = await collectPayment(db, {
          orderId: op.payload.orderId,
          cashSessionId: op.payload.cashSessionId,
          actorId: actor.userId,
          deviceId: op.deviceId,
          provisionalNumber: op.payload.provisionalNumber,
          payments: [
            {
              method: op.payload.method,
              amount: op.payload.amount,
              idempotencyKey: op.payload.idempotencyKey,
              ...(op.payload.reference
                ? { reference: op.payload.reference }
                : {}),
            },
          ],
        });
        fiscalNumber = result.fiscalNumber;
        break;
      }
      case "cash.open": {
        if (!(await assertUserOnDevice(db, op.deviceId, op.payload.openedBy))) {
          await markSync(db, {
            id: op.id,
            deviceId: op.deviceId,
            type: op.type,
            payload: op.payload,
            status: "REJECTED",
            error: "OPENER_NOT_ON_DEVICE",
            userId: actor.userId,
          });
          return {
            id: op.id,
            status: "rejected",
            reason: "OPENER_NOT_ON_DEVICE",
          };
        }
        const existing = await db.cashSession.findUnique({
          where: { id: op.payload.cashSessionId },
        });
        if (!existing) {
          await openSession(db, {
            id: op.payload.cashSessionId,
            openedBy: op.payload.openedBy,
            openingFloat: op.payload.openingFloat,
          });
        }
        break;
      }
      case "cash.close": {
        if (!(await assertUserOnDevice(db, op.deviceId, op.payload.closedBy))) {
          await markSync(db, {
            id: op.id,
            deviceId: op.deviceId,
            type: op.type,
            payload: op.payload,
            status: "REJECTED",
            error: "CLOSER_NOT_ON_DEVICE",
            userId: actor.userId,
          });
          return {
            id: op.id,
            status: "rejected",
            reason: "CLOSER_NOT_ON_DEVICE",
          };
        }
        await closeSession(db, {
          sessionId: op.payload.cashSessionId,
          closedBy: op.payload.closedBy,
          countedCash: op.payload.countedCash,
          deviceId: op.deviceId,
        });
        break;
      }
      default: {
        const _exhaustive: never = op;
        void _exhaustive;
        return {
          id: (op as { id: string }).id,
          status: "rejected",
          reason: "UNKNOWN_TYPE",
        };
      }
    }

    await markSync(db, {
      id: op.id,
      deviceId: op.deviceId,
      type: op.type,
      payload: op.payload,
      status: "APPLIED",
      userId: actor.userId,
    });

    await audit(
      {
        actorId: actor.userId,
        deviceId: op.deviceId,
        action: `sync.${op.type}`,
        entityType: "SyncOperation",
        entityId: op.id,
        after: { type: op.type },
      },
      db,
    );

    return fiscalNumber !== undefined
      ? { id: op.id, status: "applied", fiscalNumber }
      : { id: op.id, status: "applied" };
  } catch (error) {
    const reason = error instanceof Error ? error.message : "SYNC_ERROR";
    if (
      reason.includes("Unique constraint") ||
      reason === "ALREADY_PAID" ||
      reason === "ALREADY_VOIDED" ||
      reason === "SESSION_ALREADY_OPEN"
    ) {
      await markSync(db, {
        id: op.id,
        deviceId: op.deviceId,
        type: op.type,
        payload: op.payload,
        status: "DUPLICATE",
        userId: actor.userId,
      });
      return { id: op.id, status: "duplicate" };
    }

    // Transient Serializable conflicts: leave PENDING so the client can retry.
    if (/serialize|write conflict|deadlock/i.test(reason)) {
      await markSync(db, {
        id: op.id,
        deviceId: op.deviceId,
        type: op.type,
        payload: op.payload,
        status: "PENDING",
        error: reason,
        userId: actor.userId,
      });
      return { id: op.id, status: "rejected", reason };
    }

    await markSync(db, {
      id: op.id,
      deviceId: op.deviceId,
      type: op.type,
      payload: op.payload,
      status: "REJECTED",
      error: reason,
      userId: actor.userId,
    });
    return { id: op.id, status: "rejected", reason };
  }
}

export async function processSyncBatch(
  db: PrismaClient,
  input: { deviceId: string; operations: SyncOperationInput[] },
): Promise<SyncOpResult[]> {
  const results: SyncOpResult[] = [];
  for (const op of input.operations) {
    results.push(
      await processSyncOperation(db, op, { deviceId: input.deviceId }),
    );
  }
  return results;
}
