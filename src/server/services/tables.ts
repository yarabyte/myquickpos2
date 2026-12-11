import type { Prisma, PrismaClient, TableStatus } from "@prisma/client";
import { posEvents } from "@/server/services/pos-events";

const zoneSelect = {
  id: true,
  name: true,
  sortOrder: true,
  createdAt: true,
  updatedAt: true,
} as const;

const tableSelect = {
  id: true,
  zoneId: true,
  number: true,
  seats: true,
  status: true,
  createdAt: true,
  updatedAt: true,
} as const;

function publishTable(tableId: string, status: TableStatus) {
  posEvents.publish({
    type: "table.updated",
    payload: { tableId, status },
  });
}

export async function listZones(db: PrismaClient) {
  return db.zone.findMany({
    where: { deletedAt: null },
    orderBy: { sortOrder: "asc" },
    select: zoneSelect,
  });
}

export async function createZone(db: PrismaClient, input: { name: string }) {
  const maxSort = await db.zone.aggregate({
    where: { deletedAt: null },
    _max: { sortOrder: true },
  });
  return db.zone.create({
    data: {
      name: input.name,
      sortOrder: (maxSort._max.sortOrder ?? -1) + 1,
    },
    select: zoneSelect,
  });
}

export async function updateZone(
  db: PrismaClient,
  input: { id: string; name: string },
) {
  const existing = await db.zone.findFirst({
    where: { id: input.id, deletedAt: null },
  });
  if (!existing) {
    throw new Error("NOT_FOUND");
  }
  return db.zone.update({
    where: { id: input.id },
    data: { name: input.name },
    select: zoneSelect,
  });
}

export async function reorderZones(
  db: PrismaClient,
  input: { orderedIds: string[] },
) {
  await db.$transaction(
    input.orderedIds.map((id, sortOrder) =>
      db.zone.updateMany({
        where: { id, deletedAt: null },
        data: { sortOrder },
      }),
    ),
  );
  return listZones(db);
}

export async function softDeleteZone(db: PrismaClient, input: { id: string }) {
  const existing = await db.zone.findFirst({
    where: { id: input.id, deletedAt: null },
  });
  if (!existing) {
    throw new Error("NOT_FOUND");
  }
  await db.zone.update({
    where: { id: input.id },
    data: { deletedAt: new Date() },
  });
}

export async function createTable(
  db: PrismaClient,
  input: { zoneId: string; number: number; seats?: number },
) {
  const zone = await db.zone.findFirst({
    where: { id: input.zoneId, deletedAt: null },
  });
  if (!zone) {
    throw new Error("ZONE_NOT_FOUND");
  }
  try {
    return await db.table.create({
      data: {
        zoneId: input.zoneId,
        number: input.number,
        seats: input.seats ?? 4,
      },
      select: tableSelect,
    });
  } catch {
    throw new Error("DUPLICATE_TABLE_NUMBER");
  }
}

export async function updateTable(
  db: PrismaClient,
  input: {
    id: string;
    number?: number;
    seats?: number;
    zoneId?: string;
  },
) {
  const existing = await db.table.findFirst({
    where: { id: input.id, deletedAt: null },
  });
  if (!existing) {
    throw new Error("NOT_FOUND");
  }
  if (input.zoneId) {
    const zone = await db.zone.findFirst({
      where: { id: input.zoneId, deletedAt: null },
    });
    if (!zone) {
      throw new Error("ZONE_NOT_FOUND");
    }
  }
  const data: Prisma.TableUpdateInput = {};
  if (input.number !== undefined) data.number = input.number;
  if (input.seats !== undefined) data.seats = input.seats;
  if (input.zoneId !== undefined) {
    data.zone = { connect: { id: input.zoneId } };
  }
  try {
    return await db.table.update({
      where: { id: input.id },
      data,
      select: tableSelect,
    });
  } catch {
    throw new Error("DUPLICATE_TABLE_NUMBER");
  }
}

export async function softDeleteTable(db: PrismaClient, input: { id: string }) {
  const existing = await db.table.findFirst({
    where: { id: input.id, deletedAt: null },
  });
  if (!existing) {
    throw new Error("NOT_FOUND");
  }
  await db.table.update({
    where: { id: input.id },
    data: { deletedAt: new Date() },
  });
}

export async function setTableStatus(
  db: PrismaClient,
  input: { tableId: string; status: TableStatus },
) {
  const existing = await db.table.findFirst({
    where: { id: input.tableId, deletedAt: null },
  });
  if (!existing) {
    throw new Error("NOT_FOUND");
  }
  const table = await db.table.update({
    where: { id: input.tableId },
    data: { status: input.status },
    select: tableSelect,
  });
  publishTable(table.id, table.status);
  return table;
}

export async function listFloorPlan(db: PrismaClient) {
  return db.zone.findMany({
    where: { deletedAt: null },
    orderBy: { sortOrder: "asc" },
    select: {
      ...zoneSelect,
      tables: {
        where: { deletedAt: null },
        orderBy: { number: "asc" },
        select: tableSelect,
      },
    },
  });
}
