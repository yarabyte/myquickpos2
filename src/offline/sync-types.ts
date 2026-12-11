import { z } from "zod";

export const syncOpTypeSchema = z.enum([
  "order.create",
  "order.addLine",
  "order.send",
  "order.voidLine",
  "discount.apply",
  "payment.collect",
  "cash.open",
  "cash.close",
]);

export type SyncOpType = z.infer<typeof syncOpTypeSchema>;

const baseOp = z.object({
  id: z.string().min(8).max(64),
  deviceId: z.string().min(1),
  userId: z.string().min(1).optional(),
  createdAt: z.string().datetime(),
  baseVersion: z.number().int().nonnegative().optional(),
});

export const syncOperationSchema = z.discriminatedUnion("type", [
  baseOp.extend({
    type: z.literal("order.create"),
    payload: z
      .object({
        orderId: z.string().min(1),
        tableId: z.string().nullable().optional(),
        outlet: z.enum(["SALLE", "BAR"]),
        covers: z.number().int().positive(),
        waiterId: z.string().min(1),
        partyLabel: z.string().min(1).max(40).optional(),
      })
      .strict(),
  }),
  baseOp.extend({
    type: z.literal("order.addLine"),
    payload: z
      .object({
        orderId: z.string().min(1),
        lineId: z.string().min(1),
        productId: z.string().min(1),
        qty: z.number().int().positive(),
        unitPrice: z.number().int().nonnegative(),
        vatRateBp: z.number().int().nonnegative(),
        snapshotAt: z.string().datetime(),
        optionIds: z.array(z.string()).optional(),
        comment: z.string().max(200).optional(),
      })
      .strict(),
  }),
  baseOp.extend({
    type: z.literal("order.send"),
    payload: z.object({ orderId: z.string().min(1) }).strict(),
  }),
  baseOp.extend({
    type: z.literal("order.voidLine"),
    payload: z
      .object({
        orderId: z.string().min(1),
        lineId: z.string().min(1),
        reason: z.string().min(1).max(200),
        /** Transient PIN for HTTPS sync only — never persist in Dexie. */
        managerPinProof: z.string().regex(/^\d{4}$/),
      })
      .strict(),
  }),
  baseOp.extend({
    type: z.literal("discount.apply"),
    payload: z
      .object({
        orderId: z.string().min(1),
        scope: z.enum(["ORDER", "LINE"]),
        type: z.enum(["PERCENT", "AMOUNT"]),
        value: z.number().int().nonnegative(),
        lineId: z.string().optional(),
        /** Transient PIN for HTTPS sync only — never persist in Dexie. */
        managerPinProof: z.string().regex(/^\d{4}$/),
      })
      .strict(),
  }),
  baseOp.extend({
    type: z.literal("payment.collect"),
    payload: z
      .object({
        orderId: z.string().min(1),
        idempotencyKey: z.string().min(1),
        provisionalNumber: z.string().min(1),
        method: z.enum(["CASH", "CARD", "ORANGE_MONEY", "MTN_MOMO"]),
        amount: z.number().int().positive(),
        cashGiven: z.number().int().nonnegative().optional(),
        reference: z.string().max(120).optional(),
        cashSessionId: z.string().min(1),
      })
      .strict(),
  }),
  baseOp.extend({
    type: z.literal("cash.open"),
    payload: z
      .object({
        cashSessionId: z.string().min(1),
        openingFloat: z.number().int().nonnegative(),
        openedBy: z.string().min(1),
      })
      .strict(),
  }),
  baseOp.extend({
    type: z.literal("cash.close"),
    payload: z
      .object({
        cashSessionId: z.string().min(1),
        countedCash: z.number().int().nonnegative(),
        closedBy: z.string().min(1),
      })
      .strict(),
  }),
]);

export type SyncOperationInput = z.infer<typeof syncOperationSchema>;

export const syncBatchSchema = z
  .object({
    deviceId: z.string().min(1),
    operations: z.array(syncOperationSchema).min(1).max(50),
  })
  .strict();

export type SyncOpResult =
  | { id: string; status: "applied"; fiscalNumber?: number }
  | { id: string; status: "duplicate" }
  | { id: string; status: "rejected"; reason: string };
