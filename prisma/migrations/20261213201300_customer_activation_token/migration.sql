-- Lien d’activation client WhatsApp (jeton hashé, usage unique).
CREATE TABLE "CustomerActivationToken" (
    "id" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CustomerActivationToken_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CustomerActivationToken_tokenHash_key" ON "CustomerActivationToken"("tokenHash");

CREATE INDEX "CustomerActivationToken_customerId_idx" ON "CustomerActivationToken"("customerId");

ALTER TABLE "CustomerActivationToken" ADD CONSTRAINT "CustomerActivationToken_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

UPDATE "MessageTemplate"
SET
  "body" = 'Bienvenue chez {{restaurant}}. Ouvrez votre espace client : {{link}}',
  "updatedAt" = CURRENT_TIMESTAMP
WHERE "key" = 'customer.activation';
