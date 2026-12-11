-- CreateEnum
CREATE TYPE "ConsentType" AS ENUM ('LOYALTY', 'MARKETING');

-- CreateEnum
CREATE TYPE "ConsentSource" AS ENUM ('SIGNUP', 'PREFERENCES', 'STOP', 'STAFF', 'IMPORT');

-- CreateEnum
CREATE TYPE "OutboundMessageStatus" AS ENUM ('QUEUED', 'SENDING', 'SENT', 'DELIVERED', 'READ', 'FAILED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "CustomerSource" AS ENUM ('SELF_SIGNUP', 'STAFF_EXPRESS', 'IMPORT');

-- AlterTable Customer
ALTER TABLE "Customer" ADD COLUMN IF NOT EXISTS "userId" TEXT;
ALTER TABLE "Customer" ADD COLUMN IF NOT EXISTS "birthDay" INTEGER;
ALTER TABLE "Customer" ADD COLUMN IF NOT EXISTS "birthMonth" INTEGER;
ALTER TABLE "Customer" ADD COLUMN IF NOT EXISTS "source" "CustomerSource" NOT NULL DEFAULT 'SELF_SIGNUP';
ALTER TABLE "Customer" ADD COLUMN IF NOT EXISTS "tags" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Customer" ADD COLUMN IF NOT EXISTS "anonymizedAt" TIMESTAMP(3);

CREATE UNIQUE INDEX IF NOT EXISTS "Customer_userId_key" ON "Customer"("userId");
CREATE INDEX IF NOT EXISTS "Customer_lastName_firstName_idx" ON "Customer"("lastName", "firstName");
CREATE INDEX IF NOT EXISTS "Customer_createdAt_idx" ON "Customer"("createdAt");

DO $$ BEGIN
  ALTER TABLE "Customer" ADD CONSTRAINT "Customer_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Consent
CREATE TABLE "Consent" (
    "id" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "type" "ConsentType" NOT NULL,
    "granted" BOOLEAN NOT NULL,
    "version" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "source" "ConsentSource" NOT NULL,

    CONSTRAINT "Consent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Consent_customerId_type_at_idx" ON "Consent"("customerId", "type", "at");

ALTER TABLE "Consent" ADD CONSTRAINT "Consent_customerId_fkey"
  FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- MessageTemplate
CREATE TABLE "MessageTemplate" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MessageTemplate_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "MessageTemplate_key_key" ON "MessageTemplate"("key");

-- OutboundMessage (replaces WhatsAppOutbox)
CREATE TABLE "OutboundMessage" (
    "id" TEXT NOT NULL,
    "to" TEXT NOT NULL,
    "templateKey" TEXT,
    "body" TEXT NOT NULL,
    "variables" JSONB,
    "priority" INTEGER NOT NULL DEFAULT 1,
    "status" "OutboundMessageStatus" NOT NULL DEFAULT 'QUEUED',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "providerId" TEXT,
    "error" TEXT,
    "requiresMarketingConsent" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "sentAt" TIMESTAMP(3),

    CONSTRAINT "OutboundMessage_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "OutboundMessage_status_priority_nextAttemptAt_idx"
  ON "OutboundMessage"("status", "priority", "nextAttemptAt");
CREATE INDEX "OutboundMessage_to_createdAt_idx" ON "OutboundMessage"("to", "createdAt");
CREATE INDEX "OutboundMessage_providerId_idx" ON "OutboundMessage"("providerId");

-- Migrate legacy outbox if present
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_name = 'WhatsAppOutbox'
  ) THEN
    INSERT INTO "OutboundMessage" (
      "id", "to", "body", "priority", "status", "attempts", "createdAt", "updatedAt", "sentAt", "nextAttemptAt"
    )
    SELECT
      "id",
      "phone",
      "body",
      CASE WHEN "priority" >= 9 THEN 9 WHEN "priority" <= 1 THEN 1 ELSE LEAST(9, GREATEST(1, "priority")) END,
      CASE
        WHEN "status" = 'SENT' THEN 'SENT'::"OutboundMessageStatus"
        WHEN "status" = 'FAILED' THEN 'FAILED'::"OutboundMessageStatus"
        ELSE 'QUEUED'::"OutboundMessageStatus"
      END,
      "attempts",
      "createdAt",
      COALESCE("sentAt", "createdAt"),
      "sentAt",
      COALESCE("sentAt", "createdAt")
    FROM "WhatsAppOutbox"
    ON CONFLICT DO NOTHING;

    DROP TABLE "WhatsAppOutbox";
  END IF;
END $$;

-- InboundEvent
CREATE TABLE "InboundEvent" (
    "id" TEXT NOT NULL,
    "providerEventId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "processedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InboundEvent_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "InboundEvent_providerEventId_key" ON "InboundEvent"("providerEventId");
CREATE INDEX "InboundEvent_type_createdAt_idx" ON "InboundEvent"("type", "createdAt");

-- WhatsAppQueueState singleton
CREATE TABLE "WhatsAppQueueState" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "tokens" DOUBLE PRECISION NOT NULL DEFAULT 20,
    "capacity" INTEGER NOT NULL DEFAULT 20,
    "ratePerMinute" INTEGER NOT NULL DEFAULT 20,
    "lastRefillAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentToday" INTEGER NOT NULL DEFAULT 0,
    "dailyCap" INTEGER NOT NULL DEFAULT 2000,
    "dayKey" TEXT NOT NULL DEFAULT '',
    "paused" BOOLEAN NOT NULL DEFAULT false,
    "pausedReason" TEXT,
    "pausedAt" TIMESTAMP(3),
    "sessionConnected" BOOLEAN NOT NULL DEFAULT true,
    "campaignStartHour" INTEGER NOT NULL DEFAULT 8,
    "campaignEndHour" INTEGER NOT NULL DEFAULT 20,
    "alertSentAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WhatsAppQueueState_pkey" PRIMARY KEY ("id")
);

INSERT INTO "WhatsAppQueueState" ("id", "updatedAt") VALUES ('default', CURRENT_TIMESTAMP)
ON CONFLICT DO NOTHING;

-- Customer number sequence
CREATE TABLE "CustomerNumberSequence" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "value" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "CustomerNumberSequence_pkey" PRIMARY KEY ("id")
);

INSERT INTO "CustomerNumberSequence" ("id", "value") VALUES ('default', 0)
ON CONFLICT DO NOTHING;

-- Seed default templates
INSERT INTO "MessageTemplate" ("id", "key", "body", "active", "createdAt", "updatedAt") VALUES
  ('tmpl_otp', 'otp', 'MyQuickPOS : votre code est {{code}}. Valable 5 minutes.', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('tmpl_activation', 'customer.activation', 'Bienvenue chez {{restaurant}}. Activez votre espace client : {{link}}', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT DO NOTHING;
