"use server";

import { z } from "zod";
import { createAction } from "@/lib/action";
import { prisma } from "@/lib/db";
import { Permission } from "@/lib/rbac";
import { buildActionContext } from "@/lib/session";
import {
  DASHBOARD_MAX_DAYS,
  inclusiveDayCount,
} from "@/server/domain/dashboard-period";
import {
  getDashboardStats,
  previousPeriod,
  statsToCsv,
} from "@/server/services/stats";

const periodSchema = z
  .object({
    from: z.string().datetime(),
    to: z.string().datetime(),
  })
  .strict();

export const getDashboardStatsAction = createAction({
  name: "getDashboardStats",
  permission: Permission.STATS_VIEW,
  schema: periodSchema,
  getContext: buildActionContext,
  handler: async (input) => {
    const from = new Date(input.from);
    const to = new Date(input.to);
    if (to.getTime() <= from.getTime()) {
      throw new Error("INVALID_PERIOD");
    }
    if (inclusiveDayCount(from, to) > DASHBOARD_MAX_DAYS) {
      throw new Error("INVALID_PERIOD");
    }
    const { prevFrom, prevTo } = previousPeriod(from, to);
    return getDashboardStats(prisma, { from, to, prevFrom, prevTo });
  },
});

export const exportDashboardCsvAction = createAction({
  name: "exportDashboardCsv",
  permission: Permission.STATS_VIEW,
  auditAction: "stats.export",
  schema: periodSchema,
  getContext: buildActionContext,
  handler: async (input) => {
    const from = new Date(input.from);
    const to = new Date(input.to);
    if (to.getTime() <= from.getTime()) {
      throw new Error("INVALID_PERIOD");
    }
    if (inclusiveDayCount(from, to) > DASHBOARD_MAX_DAYS) {
      throw new Error("INVALID_PERIOD");
    }
    const { prevFrom, prevTo } = previousPeriod(from, to);
    const stats = await getDashboardStats(prisma, {
      from,
      to,
      prevFrom,
      prevTo,
    });
    return statsToCsv(stats);
  },
});
