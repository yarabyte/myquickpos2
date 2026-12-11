import type { Prisma, PrismaClient, ReservationStatus } from "@prisma/client";
import { v7 as uuidv7 } from "uuid";
import { openOrder } from "@/server/services/orders";

const reservationInclude = {
  company: { select: { id: true, legalName: true, deletedAt: true } },
  quote: { select: { id: true, status: true, totalTtc: true } },
  order: { select: { id: true, status: true } },
} satisfies Prisma.ReservationInclude;

export async function listReservations(
  db: PrismaClient,
  input: { from: Date; to: Date },
) {
  return db.reservation.findMany({
    where: {
      date: { gte: input.from, lte: input.to },
      company: { deletedAt: null },
    },
    orderBy: [{ date: "asc" }, { slot: "asc" }],
    include: reservationInclude,
  });
}

export async function createReservation(
  db: PrismaClient,
  input: {
    companyId: string;
    date: Date;
    slot: string;
    covers: number;
    zoneId?: string;
    tableIds?: string[];
    notes?: string;
    quoteId?: string;
    status?: "TENTATIVE" | "CONFIRMED";
  },
) {
  const company = await db.company.findFirst({
    where: { id: input.companyId, deletedAt: null },
  });
  if (!company) {
    throw new Error("NOT_FOUND");
  }
  if (input.covers < 1) {
    throw new Error("BAD_REQUEST");
  }
  return db.reservation.create({
    data: {
      companyId: input.companyId,
      date: input.date,
      slot: input.slot.trim(),
      covers: input.covers,
      zoneId: input.zoneId ?? null,
      ...(input.tableIds ? { tableIds: input.tableIds } : {}),
      notes: input.notes?.trim() || null,
      quoteId: input.quoteId ?? null,
      status: input.status ?? "TENTATIVE",
    },
    include: reservationInclude,
  });
}

export async function updateReservation(
  db: PrismaClient,
  input: {
    reservationId: string;
    date?: Date;
    slot?: string;
    covers?: number;
    zoneId?: string | null;
    tableIds?: string[] | null;
    notes?: string | null;
    status?: ReservationStatus;
  },
) {
  const existing = await db.reservation.findUnique({
    where: { id: input.reservationId },
    include: { company: true },
  });
  if (!existing || existing.company.deletedAt) {
    throw new Error("NOT_FOUND");
  }
  if (existing.status === "SEATED" || existing.status === "CANCELLED") {
    throw new Error("RESERVATION_LOCKED");
  }

  return db.reservation.update({
    where: { id: input.reservationId },
    data: {
      ...(input.date !== undefined ? { date: input.date } : {}),
      ...(input.slot !== undefined ? { slot: input.slot.trim() } : {}),
      ...(input.covers !== undefined ? { covers: input.covers } : {}),
      ...(input.zoneId !== undefined ? { zoneId: input.zoneId } : {}),
      ...(input.tableIds !== undefined
        ? { tableIds: input.tableIds ?? [] }
        : {}),
      ...(input.notes !== undefined ? { notes: input.notes } : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
    },
    include: reservationInclude,
  });
}

export async function cancelReservation(
  db: PrismaClient,
  reservationId: string,
) {
  const existing = await db.reservation.findUnique({
    where: { id: reservationId },
  });
  if (!existing) {
    throw new Error("NOT_FOUND");
  }
  if (existing.status === "SEATED") {
    throw new Error("RESERVATION_LOCKED");
  }
  return db.reservation.update({
    where: { id: reservationId },
    data: { status: "CANCELLED" },
    include: reservationInclude,
  });
}

async function linkOrderToReservation(
  db: PrismaClient,
  input: {
    reservationId: string;
    tableId?: string;
    waiterId: string;
    orderId: string;
  },
) {
  const reservation = await db.reservation.findUnique({
    where: { id: input.reservationId },
    include: { order: true, company: true },
  });
  if (!reservation || reservation.company.deletedAt) {
    throw new Error("NOT_FOUND");
  }
  if (reservation.status === "CANCELLED") {
    throw new Error("RESERVATION_CANCELLED");
  }

  const order = await db.order.findUnique({ where: { id: input.orderId } });
  if (!order) {
    throw new Error("NOT_FOUND");
  }

  await db.$transaction(async (tx) => {
    await tx.order.update({
      where: { id: input.orderId },
      data: {
        companyId: reservation.companyId,
        reservationId: reservation.id,
        covers: reservation.covers,
        ...(input.tableId ? { tableId: input.tableId } : {}),
        waiterId: input.waiterId,
      },
    });
    await tx.reservation.update({
      where: { id: reservation.id },
      data: { status: "SEATED" },
    });
  });

  return db.reservation.findUniqueOrThrow({
    where: { id: input.reservationId },
    include: reservationInclude,
  });
}

export async function seatReservation(
  db: PrismaClient,
  input: {
    reservationId: string;
    tableId?: string;
    waiterId: string;
    orderId: string;
  },
) {
  return linkOrderToReservation(db, input);
}

export async function convertReservationToOrder(
  db: PrismaClient,
  input: {
    reservationId: string;
    tableId?: string;
    waiterId: string;
    outlet?: "SALLE" | "BAR";
  },
) {
  const reservation = await db.reservation.findUnique({
    where: { id: input.reservationId },
    include: { order: true, company: true },
  });
  if (!reservation || reservation.company.deletedAt) {
    throw new Error("NOT_FOUND");
  }
  if (reservation.order) {
    return reservation;
  }

  const orderId = uuidv7();
  await openOrder(db, {
    id: orderId,
    ...(input.tableId ? { tableId: input.tableId } : {}),
    outlet: input.outlet ?? "SALLE",
    covers: reservation.covers,
    waiterId: input.waiterId,
  });

  return linkOrderToReservation(db, {
    reservationId: input.reservationId,
    ...(input.tableId ? { tableId: input.tableId } : {}),
    waiterId: input.waiterId,
    orderId,
  });
}
