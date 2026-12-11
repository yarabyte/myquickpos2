-- AlterTable PrintJob: kind, nullable ticketId, index on kind
ALTER TABLE "PrintJob" ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'RECEIPT';
ALTER TABLE "PrintJob" ALTER COLUMN "ticketId" DROP NOT NULL;
CREATE INDEX "PrintJob_kind_createdAt_idx" ON "PrintJob"("kind", "createdAt");
