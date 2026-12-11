-- Lot 6: campaign entity + aggregate indexes

CREATE TYPE "CampaignStatus" AS ENUM ('DRAFT', 'SCHEDULED', 'RUNNING', 'PAUSED', 'COMPLETED', 'CANCELLED');

CREATE TABLE "Campaign" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "imageUrl" TEXT,
    "status" "CampaignStatus" NOT NULL DEFAULT 'DRAFT',
    "segment" JSONB NOT NULL DEFAULT '{}',
    "recipientCount" INTEGER NOT NULL DEFAULT 0,
    "scheduledFor" TIMESTAMP(3),
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Campaign_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Campaign_status_scheduledFor_idx" ON "Campaign"("status", "scheduledFor");
CREATE INDEX "Campaign_createdAt_idx" ON "Campaign"("createdAt");

ALTER TABLE "OutboundMessage" ADD COLUMN IF NOT EXISTS "campaignId" TEXT;
CREATE INDEX IF NOT EXISTS "OutboundMessage_campaignId_status_idx" ON "OutboundMessage"("campaignId", "status");

ALTER TABLE "OutboundMessage" ADD CONSTRAINT "OutboundMessage_campaignId_fkey"
  FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Aggregate-friendly indexes
CREATE INDEX IF NOT EXISTS "Payment_method_createdAt_idx"
  ON "Payment"("method", "createdAt");
CREATE INDEX IF NOT EXISTS "Order_waiterId_status_idx"
  ON "Order"("waiterId", "status");
CREATE INDEX IF NOT EXISTS "OrderLine_productId_idx"
  ON "OrderLine"("productId");
