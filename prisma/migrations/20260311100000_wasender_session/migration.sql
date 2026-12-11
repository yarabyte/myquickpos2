-- CreateTable
CREATE TABLE "WasenderSession" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "providerSessionId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "apiKeyEnc" TEXT NOT NULL,
    "webhookSecretEnc" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'NEED_SCAN',
    "lastQrAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WasenderSession_pkey" PRIMARY KEY ("id")
);
