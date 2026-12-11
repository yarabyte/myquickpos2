"use server";

import { z } from "zod";
import { createAction } from "@/lib/action";
import { prisma } from "@/lib/db";
import { Permission } from "@/lib/rbac";
import { buildActionContext } from "@/lib/session";
import {
  cancelReservation,
  convertReservationToOrder,
  createReservation,
  listReservations,
  seatReservation,
  updateReservation,
} from "@/server/services/reservations";

export const listReservationsAction = createAction({
  name: "listReservations",
  permission: Permission.RESERVATION_MANAGE,
  schema: z
    .object({
      from: z.coerce.date(),
      to: z.coerce.date(),
    })
    .strict(),
  getContext: buildActionContext,
  handler: async (input) => listReservations(prisma, input),
});

export const createReservationAction = createAction({
  name: "createReservation",
  permission: Permission.RESERVATION_MANAGE,
  auditAction: "reservation.create",
  schema: z
    .object({
      companyId: z.string().min(1),
      date: z.coerce.date(),
      slot: z.string().min(1).max(40),
      covers: z.number().int().min(1).max(500),
      zoneId: z.string().min(1).optional(),
      tableIds: z.array(z.string().min(1)).max(20).optional(),
      notes: z.string().max(2000).optional(),
      quoteId: z.string().min(1).optional(),
      status: z.enum(["TENTATIVE", "CONFIRMED"]).optional(),
    })
    .strict(),
  getContext: buildActionContext,
  handler: async (input) =>
    createReservation(prisma, {
      companyId: input.companyId,
      date: input.date,
      slot: input.slot,
      covers: input.covers,
      ...(input.zoneId !== undefined ? { zoneId: input.zoneId } : {}),
      ...(input.tableIds !== undefined ? { tableIds: input.tableIds } : {}),
      ...(input.notes !== undefined ? { notes: input.notes } : {}),
      ...(input.quoteId !== undefined ? { quoteId: input.quoteId } : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
    }),
});

export const updateReservationAction = createAction({
  name: "updateReservation",
  permission: Permission.RESERVATION_MANAGE,
  auditAction: "reservation.update",
  schema: z
    .object({
      reservationId: z.string().min(1),
      date: z.coerce.date().optional(),
      slot: z.string().min(1).max(40).optional(),
      covers: z.number().int().min(1).max(500).optional(),
      zoneId: z.string().min(1).nullable().optional(),
      tableIds: z.array(z.string().min(1)).max(20).nullable().optional(),
      notes: z.string().max(2000).nullable().optional(),
      status: z
        .enum(["TENTATIVE", "CONFIRMED", "CANCELLED", "NO_SHOW"])
        .optional(),
    })
    .strict(),
  getContext: buildActionContext,
  handler: async (input) =>
    updateReservation(prisma, {
      reservationId: input.reservationId,
      ...(input.date !== undefined ? { date: input.date } : {}),
      ...(input.slot !== undefined ? { slot: input.slot } : {}),
      ...(input.covers !== undefined ? { covers: input.covers } : {}),
      ...(input.zoneId !== undefined ? { zoneId: input.zoneId } : {}),
      ...(input.tableIds !== undefined ? { tableIds: input.tableIds } : {}),
      ...(input.notes !== undefined ? { notes: input.notes } : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
    }),
});

export const cancelReservationAction = createAction({
  name: "cancelReservation",
  permission: Permission.RESERVATION_MANAGE,
  auditAction: "reservation.cancel",
  schema: z.object({ reservationId: z.string().min(1) }).strict(),
  getContext: buildActionContext,
  handler: async (input) => cancelReservation(prisma, input.reservationId),
});

export const seatReservationAction = createAction({
  name: "seatReservation",
  permission: Permission.RESERVATION_MANAGE,
  auditAction: "reservation.seat",
  schema: z
    .object({
      reservationId: z.string().min(1),
      orderId: z.string().min(1),
      waiterId: z.string().min(1),
      tableId: z.string().min(1).optional(),
    })
    .strict(),
  getContext: buildActionContext,
  handler: async (input) =>
    seatReservation(prisma, {
      reservationId: input.reservationId,
      orderId: input.orderId,
      waiterId: input.waiterId,
      ...(input.tableId ? { tableId: input.tableId } : {}),
    }),
});

export const convertReservationToOrderAction = createAction({
  name: "convertReservationToOrder",
  permission: Permission.RESERVATION_MANAGE,
  auditAction: "reservation.convert_order",
  schema: z
    .object({
      reservationId: z.string().min(1),
      waiterId: z.string().min(1),
      tableId: z.string().min(1).optional(),
      outlet: z.enum(["SALLE", "BAR"]).optional(),
    })
    .strict(),
  getContext: buildActionContext,
  handler: async (input) =>
    convertReservationToOrder(prisma, {
      reservationId: input.reservationId,
      waiterId: input.waiterId,
      ...(input.tableId ? { tableId: input.tableId } : {}),
      ...(input.outlet ? { outlet: input.outlet } : {}),
    }),
});
