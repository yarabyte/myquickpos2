import { logger } from "@/lib/logger";
import { getEnv } from "@/lib/env";
import { prisma } from "@/lib/db";
import { processNextOutboundMessage } from "@/server/services/whatsapp-queue";
import { WasenderClient } from "@/server/services/wasender-client";
import {
  expireVouchersJob,
  remindVoucherExpiryJob,
  sendBirthdayMessagesJob,
} from "@/server/services/loyalty-jobs";
import { processDueReminders } from "@/server/services/invoice-reminders";
import { markOverdueInvoices } from "@/server/services/invoices";
import { finalizeCompletedCampaigns } from "@/server/services/campaigns";

const QUEUE = "whatsapp.drain";
const Q_EXPIRE = "vouchers.expire";
const Q_REMIND = "vouchers.remind";
const Q_BIRTHDAY = "loyalty.birthdays";
const Q_INV_REMIND = "invoices.remind";
const Q_INV_OVERDUE = "invoices.overdue";
const Q_CAMPAIGN = "campaigns.finalize";

/**
 * Background worker: WhatsApp drain + loyalty/voucher/invoice/campaign jobs.
 */
async function main(): Promise<void> {
  getEnv();

  const { PgBoss } = await import("pg-boss");
  const boss = new PgBoss({
    connectionString: getEnv().DATABASE_URL,
    application_name: "myquickpos-worker",
  });

  boss.on("error", (error: Error) => {
    logger.error({ err: error }, "pg-boss error");
  });

  await boss.start();
  await boss.createQueue(QUEUE, { policy: "singleton" });
  await boss.createQueue(Q_EXPIRE);
  await boss.createQueue(Q_REMIND);
  await boss.createQueue(Q_BIRTHDAY);
  await boss.createQueue(Q_INV_REMIND);
  await boss.createQueue(Q_INV_OVERDUE);
  await boss.createQueue(Q_CAMPAIGN);

  await boss.work(QUEUE, { localConcurrency: 1 }, async () => {
    const { getWasenderCredentials } =
      await import("@/server/services/wasender-credentials");
    const creds = await getWasenderCredentials(prisma);
    const client = new WasenderClient(creds?.apiKey ?? "");
    const result = await processNextOutboundMessage(prisma, client);
    const delaySeconds = Math.max(1, Math.ceil(result.waitMs / 1000));
    await boss.sendAfter(QUEUE, {}, null, delaySeconds);
    return result;
  });

  await boss.work(Q_EXPIRE, { localConcurrency: 1 }, async () => {
    const n = await expireVouchersJob(prisma);
    logger.info({ n }, "vouchers expired");
    return { n };
  });

  await boss.work(Q_REMIND, { localConcurrency: 1 }, async () => {
    const n = await remindVoucherExpiryJob(prisma);
    logger.info({ n }, "voucher reminders queued");
    return { n };
  });

  await boss.work(Q_BIRTHDAY, { localConcurrency: 1 }, async () => {
    const n = await sendBirthdayMessagesJob(prisma);
    logger.info({ n }, "birthday messages queued");
    return { n };
  });

  await boss.work(Q_INV_REMIND, { localConcurrency: 1 }, async () => {
    const n = await processDueReminders(prisma);
    logger.info({ n }, "invoice reminders processed");
    return { n };
  });

  await boss.work(Q_INV_OVERDUE, { localConcurrency: 1 }, async () => {
    const n = await markOverdueInvoices(prisma);
    logger.info({ n }, "invoices marked overdue");
    return { n };
  });

  await boss.work(Q_CAMPAIGN, { localConcurrency: 1 }, async () => {
    const n = await finalizeCompletedCampaigns(prisma);
    logger.info({ n }, "campaigns finalized");
    return { n };
  });

  await boss.schedule(QUEUE, "*/10 * * * * *", null, {
    tz: "Africa/Douala",
    precision: "second",
    singletonKey: "drain-tick",
    singletonSeconds: 8,
  });

  await boss.schedule(Q_EXPIRE, "15 0 * * *", null, { tz: "Africa/Douala" });
  await boss.schedule(Q_REMIND, "0 10 * * *", null, { tz: "Africa/Douala" });
  await boss.schedule(Q_BIRTHDAY, "5 * * * *", null, { tz: "Africa/Douala" });
  await boss.schedule(Q_INV_REMIND, "30 9 * * *", null, {
    tz: "Africa/Douala",
  });
  await boss.schedule(Q_INV_OVERDUE, "0 1 * * *", null, {
    tz: "Africa/Douala",
  });
  await boss.schedule(Q_CAMPAIGN, "*/15 * * * *", null, {
    tz: "Africa/Douala",
  });

  await boss.send(QUEUE, {}, { singletonKey: "boot", singletonSeconds: 5 });

  logger.info("worker started (whatsapp + loyalty + invoices + campaigns)");

  const shutdown = async (signal: string) => {
    logger.info({ signal }, "worker shutting down");
    await boss.stop({ graceful: true, timeout: 15_000 });
    await prisma.$disconnect();
    process.exit(0);
  };

  process.on("SIGINT", () => {
    void shutdown("SIGINT");
  });
  process.on("SIGTERM", () => {
    void shutdown("SIGTERM");
  });
}

main().catch((error: unknown) => {
  logger.error({ err: error }, "worker crashed");
  process.exit(1);
});
