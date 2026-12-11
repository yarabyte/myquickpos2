"use server";

import { z } from "zod";
import { createAction } from "@/lib/action";
import { prisma } from "@/lib/db";
import { Permission } from "@/lib/rbac";
import { buildActionContext } from "@/lib/session";
import * as tables from "@/server/services/tables";

export const listFloorPlanAction = createAction({
  name: "listFloorPlan",
  schema: z.object({}).strict(),
  permission: Permission.TABLE_MANAGE,
  getContext: buildActionContext,
  handler: async () => tables.listFloorPlan(prisma),
});

export const createZoneAction = createAction({
  name: "createZone",
  schema: z.object({ name: z.string().min(1).max(80) }).strict(),
  permission: Permission.TABLE_MANAGE,
  auditAction: "table.zone_created",
  getContext: buildActionContext,
  handler: async (input) => tables.createZone(prisma, input),
});

export const updateZoneAction = createAction({
  name: "updateZone",
  schema: z
    .object({ id: z.string().min(1), name: z.string().min(1).max(80) })
    .strict(),
  permission: Permission.TABLE_MANAGE,
  auditAction: "table.zone_updated",
  getContext: buildActionContext,
  handler: async (input) => tables.updateZone(prisma, input),
});

export const reorderZonesAction = createAction({
  name: "reorderZones",
  schema: z.object({ orderedIds: z.array(z.string().min(1)).min(1) }).strict(),
  permission: Permission.TABLE_MANAGE,
  getContext: buildActionContext,
  handler: async (input) => tables.reorderZones(prisma, input),
});

export const softDeleteZoneAction = createAction({
  name: "softDeleteZone",
  schema: z.object({ id: z.string().min(1) }).strict(),
  permission: Permission.TABLE_MANAGE,
  auditAction: "table.zone_deleted",
  getContext: buildActionContext,
  handler: async (input) => tables.softDeleteZone(prisma, input),
});

export const createTableAction = createAction({
  name: "createTable",
  schema: z
    .object({
      zoneId: z.string().min(1),
      number: z.number().int().positive(),
      seats: z.number().int().positive().max(24).optional(),
    })
    .strict(),
  permission: Permission.TABLE_MANAGE,
  auditAction: "table.created",
  getContext: buildActionContext,
  handler: async (input) =>
    tables.createTable(prisma, {
      zoneId: input.zoneId,
      number: input.number,
      ...(input.seats !== undefined ? { seats: input.seats } : {}),
    }),
});

export const updateTableAction = createAction({
  name: "updateTable",
  schema: z
    .object({
      id: z.string().min(1),
      number: z.number().int().positive().optional(),
      seats: z.number().int().positive().max(24).optional(),
      zoneId: z.string().min(1).optional(),
    })
    .strict(),
  permission: Permission.TABLE_MANAGE,
  auditAction: "table.updated",
  getContext: buildActionContext,
  handler: async (input) =>
    tables.updateTable(prisma, {
      id: input.id,
      ...(input.number !== undefined ? { number: input.number } : {}),
      ...(input.seats !== undefined ? { seats: input.seats } : {}),
      ...(input.zoneId !== undefined ? { zoneId: input.zoneId } : {}),
    }),
});

export const softDeleteTableAction = createAction({
  name: "softDeleteTable",
  schema: z.object({ id: z.string().min(1) }).strict(),
  permission: Permission.TABLE_MANAGE,
  auditAction: "table.deleted",
  getContext: buildActionContext,
  handler: async (input) => tables.softDeleteTable(prisma, input),
});

export const setTableStatusAction = createAction({
  name: "setTableStatus",
  schema: z
    .object({
      tableId: z.string().min(1),
      status: z.enum(["FREE", "OCCUPIED", "BILL_REQUESTED"]),
    })
    .strict(),
  permission: Permission.TABLE_MANAGE,
  getContext: buildActionContext,
  handler: async (input) => tables.setTableStatus(prisma, input),
});
