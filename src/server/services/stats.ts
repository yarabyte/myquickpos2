import type { PrismaClient } from "@prisma/client";
import type { Money } from "@/lib/money";
import { hourInDouala } from "@/server/domain/douala-hour";
import type { AgingBucket } from "@/server/domain/invoice";
import { summarizeInvoiceDashboard } from "@/server/domain/invoice";
import { getAgingReport } from "@/server/services/invoices";
import { withStatsCache } from "@/server/services/stats-cache";

export type PeriodInput = {
  from: Date;
  to: Date;
  /** Previous period for delta comparison (same length). */
  prevFrom: Date;
  prevTo: Date;
};

export type DashboardStats = {
  revenue: {
    current: Money;
    previous: Money;
    deltaPct: number | null;
  };
  byPaymentMethod: Array<{ method: string; amount: Money; count: number }>;
  byOutlet: Array<{ outlet: string; amount: Money; count: number }>;
  byWaiter: Array<{
    waiterId: string;
    name: string;
    amount: Money;
    tickets: number;
  }>;
  topProducts: Array<{
    productId: string;
    name: string;
    qty: number;
    amount: Money;
  }>;
  flopProducts: Array<{
    productId: string;
    name: string;
    qty: number;
    amount: Money;
  }>;
  hourlyTraffic: Array<{ hour: number; tickets: number }>;
  discountsAndVoids: Array<{
    userId: string;
    discounts: number;
    voids: number;
  }>;
  loyalty: {
    vouchersSold: number;
    vouchersGifted: number;
    vouchersRedeemed: number;
    vouchersExpired: number;
    vouchersActive: number;
    prepaidOutstanding: Money;
  };
  companies: {
    outstanding: Money;
    overdueCount: number;
    overdueAmount: Money;
    pendingCount: number;
    pendingAmount: Money;
    openCount: number;
    aging: Record<AgingBucket, Money>;
  };
};

function deltaPct(current: number, previous: number): number | null {
  if (previous === 0) {
    return current === 0 ? 0 : null;
  }
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

async function sumTicketTtc(
  db: PrismaClient,
  from: Date,
  to: Date,
): Promise<Money> {
  const rows = await db.$queryRaw<Array<{ total: bigint | number | null }>>`
    SELECT COALESCE(SUM(t."totalTtc"), 0) AS total
    FROM "Ticket" t
    WHERE t."createdAt" >= ${from} AND t."createdAt" < ${to}
  `;
  return Number(rows[0]?.total ?? 0) as Money;
}

async function buildDashboardStats(
  db: PrismaClient,
  period: PeriodInput,
): Promise<DashboardStats> {
  const { from, to, prevFrom, prevTo } = period;

  const [current, previous] = await Promise.all([
    sumTicketTtc(db, from, to),
    sumTicketTtc(db, prevFrom, prevTo),
  ]);

  const byPaymentMethod = await db.$queryRaw<
    Array<{ method: string; amount: bigint | number; count: bigint | number }>
  >`
    SELECT p.method::text AS method,
           COALESCE(SUM(p.amount), 0) AS amount,
           COUNT(*)::int AS count
    FROM "Payment" p
    INNER JOIN "Ticket" t ON t.id = p."ticketId"
    WHERE t."createdAt" >= ${from} AND t."createdAt" < ${to}
    GROUP BY p.method
    ORDER BY amount DESC
  `;

  const byOutlet = await db.$queryRaw<
    Array<{ outlet: string; amount: bigint | number; count: bigint | number }>
  >`
    SELECT o.outlet::text AS outlet,
           COALESCE(SUM(t."totalTtc"), 0) AS amount,
           COUNT(*)::int AS count
    FROM "Ticket" t
    INNER JOIN "Order" o ON o.id = t."orderId"
    WHERE t."createdAt" >= ${from} AND t."createdAt" < ${to}
    GROUP BY o.outlet
    ORDER BY amount DESC
  `;

  const byWaiter = await db.$queryRaw<
    Array<{
      waiterId: string;
      name: string;
      amount: bigint | number;
      tickets: bigint | number;
    }>
  >`
    SELECT o."waiterId" AS "waiterId",
           COALESCE(u."firstName" || ' ' || u."lastName", o."waiterId") AS name,
           COALESCE(SUM(t."totalTtc"), 0) AS amount,
           COUNT(*)::int AS tickets
    FROM "Ticket" t
    INNER JOIN "Order" o ON o.id = t."orderId"
    LEFT JOIN "User" u ON u.id = o."waiterId"
    WHERE t."createdAt" >= ${from} AND t."createdAt" < ${to}
    GROUP BY o."waiterId", u."firstName", u."lastName"
    ORDER BY amount DESC
    LIMIT 20
  `;

  const productRows = await db.$queryRaw<
    Array<{
      productId: string;
      name: string;
      qty: bigint | number;
      amount: bigint | number;
    }>
  >`
    SELECT ol."productId" AS "productId",
           pr.name AS name,
           COALESCE(SUM(ol.qty), 0)::int AS qty,
           COALESCE(SUM(ol.qty * ol."unitPrice"), 0) AS amount
    FROM "OrderLine" ol
    INNER JOIN "Order" o ON o.id = ol."orderId"
    INNER JOIN "Ticket" t ON t."orderId" = o.id
    INNER JOIN "Product" pr ON pr.id = ol."productId"
    WHERE t."createdAt" >= ${from} AND t."createdAt" < ${to}
      AND ol.status <> 'VOIDED'
    GROUP BY ol."productId", pr.name
    ORDER BY qty DESC
  `;

  const topProducts = productRows.slice(0, 10).map((r) => ({
    productId: r.productId,
    name: r.name,
    qty: Number(r.qty),
    amount: Number(r.amount) as Money,
  }));
  const flopProducts = [...productRows]
    .sort((a, b) => Number(a.qty) - Number(b.qty))
    .slice(0, 10)
    .map((r) => ({
      productId: r.productId,
      name: r.name,
      qty: Number(r.qty),
      amount: Number(r.amount) as Money,
    }));

  const ticketTimes = await db.ticket.findMany({
    where: { createdAt: { gte: from, lt: to } },
    select: { createdAt: true },
  });
  const ticketsByHour = new Map<number, number>();
  for (const ticket of ticketTimes) {
    const hour = hourInDouala(ticket.createdAt);
    ticketsByHour.set(hour, (ticketsByHour.get(hour) ?? 0) + 1);
  }
  const hourlyTraffic = [...ticketsByHour.entries()]
    .sort(([a], [b]) => a - b)
    .map(([hour, tickets]) => ({ hour, tickets }));

  const discountsAndVoids = await db.$queryRaw<
    Array<{
      userId: string;
      discounts: bigint | number;
      voids: bigint | number;
    }>
  >`
    SELECT coalesce(d."approvedBy", o."waiterId") AS "userId",
           COUNT(DISTINCT d.id)::int AS discounts,
           COUNT(DISTINCT CASE WHEN ol.status = 'VOIDED' THEN ol.id END)::int AS voids
    FROM "Order" o
    LEFT JOIN "Discount" d ON d."orderId" = o.id
    LEFT JOIN "OrderLine" ol ON ol."orderId" = o.id AND ol.status = 'VOIDED'
    INNER JOIN "Ticket" t ON t."orderId" = o.id
    WHERE t."createdAt" >= ${from} AND t."createdAt" < ${to}
    GROUP BY 1
    HAVING COUNT(DISTINCT d.id) > 0 OR COUNT(DISTINCT CASE WHEN ol.status = 'VOIDED' THEN ol.id END) > 0
    ORDER BY discounts DESC
    LIMIT 20
  `;

  const voucherStats = await db.$queryRaw<
    Array<{
      sold: bigint | number;
      gifted: bigint | number;
      redeemed: bigint | number;
      expired: bigint | number;
      active: bigint | number;
      prepaid: bigint | number;
    }>
  >`
    SELECT
      COUNT(*) FILTER (WHERE kind = 'PREPAID' AND status <> 'PENDING_PAYMENT')::int AS sold,
      COUNT(*) FILTER (WHERE "transferredOnce" = true)::int AS gifted,
      COUNT(*) FILTER (WHERE status = 'REDEEMED')::int AS redeemed,
      COUNT(*) FILTER (WHERE status = 'EXPIRED')::int AS expired,
      COUNT(*) FILTER (WHERE status = 'ACTIVE')::int AS active,
      COALESCE(SUM("priceTtcSnapshot") FILTER (WHERE kind = 'PREPAID' AND status = 'ACTIVE'), 0) AS prepaid
    FROM "Voucher"
  `;
  const vs = voucherStats[0];

  const agingReport = await getAgingReport(db);
  const invoiceSummary = summarizeInvoiceDashboard(
    agingReport.entries,
    agingReport.totalsByBucket,
  );

  return {
    revenue: {
      current,
      previous,
      deltaPct: deltaPct(current, previous),
    },
    byPaymentMethod: byPaymentMethod.map((r) => ({
      method: r.method,
      amount: Number(r.amount) as Money,
      count: Number(r.count),
    })),
    byOutlet: byOutlet.map((r) => ({
      outlet: r.outlet,
      amount: Number(r.amount) as Money,
      count: Number(r.count),
    })),
    byWaiter: byWaiter.map((r) => ({
      waiterId: r.waiterId,
      name: r.name,
      amount: Number(r.amount) as Money,
      tickets: Number(r.tickets),
    })),
    topProducts,
    flopProducts,
    hourlyTraffic: hourlyTraffic.map((r) => ({
      hour: Number(r.hour),
      tickets: Number(r.tickets),
    })),
    discountsAndVoids: discountsAndVoids.map((r) => ({
      userId: r.userId,
      discounts: Number(r.discounts),
      voids: Number(r.voids),
    })),
    loyalty: {
      vouchersSold: Number(vs?.sold ?? 0),
      vouchersGifted: Number(vs?.gifted ?? 0),
      vouchersRedeemed: Number(vs?.redeemed ?? 0),
      vouchersExpired: Number(vs?.expired ?? 0),
      vouchersActive: Number(vs?.active ?? 0),
      prepaidOutstanding: Number(vs?.prepaid ?? 0) as Money,
    },
    companies: {
      outstanding: invoiceSummary.outstanding,
      overdueCount: invoiceSummary.overdueCount,
      overdueAmount: invoiceSummary.overdueAmount,
      pendingCount: invoiceSummary.pendingCount,
      pendingAmount: invoiceSummary.pendingAmount,
      openCount: invoiceSummary.openCount,
      aging: invoiceSummary.aging,
    },
  };
}

export async function getDashboardStats(
  db: PrismaClient,
  period: PeriodInput,
): Promise<DashboardStats> {
  const key = `dash:${period.from.toISOString()}:${period.to.toISOString()}`;
  return withStatsCache(key, () => buildDashboardStats(db, period));
}

export function previousPeriod(
  from: Date,
  to: Date,
): { prevFrom: Date; prevTo: Date } {
  const ms = to.getTime() - from.getTime();
  return {
    prevFrom: new Date(from.getTime() - ms),
    prevTo: new Date(from.getTime()),
  };
}

export function statsToCsv(stats: DashboardStats): string {
  const lines = [
    "section,key,value",
    `revenue,current,${stats.revenue.current}`,
    `revenue,previous,${stats.revenue.previous}`,
    `revenue,deltaPct,${stats.revenue.deltaPct ?? ""}`,
    ...stats.byPaymentMethod.map((r) => `payment,${r.method},${r.amount}`),
    ...stats.byOutlet.map((r) => `outlet,${r.outlet},${r.amount}`),
    ...stats.byWaiter.map(
      (r) => `waiter,${r.name.replace(/,/g, " ")},${r.amount}`,
    ),
    ...stats.topProducts.map(
      (r) => `top_product,${r.name.replace(/,/g, " ")},${r.qty}`,
    ),
    `loyalty,vouchersActive,${stats.loyalty.vouchersActive}`,
    `loyalty,prepaidOutstanding,${stats.loyalty.prepaidOutstanding}`,
    `companies,outstanding,${stats.companies.outstanding}`,
    `companies,overdueCount,${stats.companies.overdueCount}`,
    `companies,overdueAmount,${stats.companies.overdueAmount}`,
    `companies,pendingCount,${stats.companies.pendingCount}`,
    `companies,pendingAmount,${stats.companies.pendingAmount}`,
    `companies,openCount,${stats.companies.openCount}`,
    `companies,agingCurrent,${stats.companies.aging.current}`,
    `companies,aging0_30,${stats.companies.aging["0-30"]}`,
    `companies,aging31_60,${stats.companies.aging["31-60"]}`,
    `companies,agingOver60,${stats.companies.aging[">60"]}`,
  ];
  return lines.join("\n");
}
