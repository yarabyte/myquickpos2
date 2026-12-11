-- Settings
ALTER TABLE "Settings" ADD COLUMN IF NOT EXISTS "birthdayHour" INTEGER NOT NULL DEFAULT 9;
ALTER TABLE "Settings" ADD COLUMN IF NOT EXISTS "prepaidVoucherValidityDays" INTEGER NOT NULL DEFAULT 90;

-- Enums
CREATE TYPE "LoyaltyCountMode" AS ENUM ('PER_COVER', 'PER_VISIT');
CREATE TYPE "LoyaltyLedgerReason" AS ENUM ('PURCHASE', 'REWARD_ISSUED', 'ADJUSTMENT');
CREATE TYPE "VoucherKind" AS ENUM ('PREPAID', 'LOYALTY_REWARD');
CREATE TYPE "VoucherStatus" AS ENUM ('PENDING_PAYMENT', 'ACTIVE', 'TRANSFER_PENDING', 'REDEEMED', 'EXPIRED', 'CANCELLED');
CREATE TYPE "VoucherTransferStatus" AS ENUM ('PENDING', 'ACCEPTED', 'CANCELLED', 'EXPIRED');

CREATE INDEX IF NOT EXISTS "Customer_birthMonth_birthDay_idx" ON "Customer"("birthMonth", "birthDay");
CREATE INDEX IF NOT EXISTS "Order_customerId_idx" ON "Order"("customerId");

CREATE TABLE "LoyaltyRule" (
    "id" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "x" INTEGER NOT NULL,
    "y" INTEGER NOT NULL,
    "eligibleProductIds" TEXT[],
    "rewardValidityDays" INTEGER NOT NULL DEFAULT 30,
    "countMode" "LoyaltyCountMode" NOT NULL DEFAULT 'PER_COVER',
    "countVouchers" BOOLEAN NOT NULL DEFAULT false,
    "activeFrom" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "LoyaltyRule_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "LoyaltyRule_version_key" ON "LoyaltyRule"("version");

CREATE TABLE "LoyaltyLedger" (
    "id" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "delta" INTEGER NOT NULL,
    "reason" "LoyaltyLedgerReason" NOT NULL,
    "ticketId" TEXT,
    "ruleVersion" INTEGER NOT NULL,
    "note" TEXT,
    "actorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "LoyaltyLedger_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "LoyaltyLedger_ticketId_reason_key" ON "LoyaltyLedger"("ticketId", "reason");
CREATE INDEX "LoyaltyLedger_customerId_createdAt_idx" ON "LoyaltyLedger"("customerId", "createdAt");
ALTER TABLE "LoyaltyLedger" ADD CONSTRAINT "LoyaltyLedger_customerId_fkey"
  FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Append-only ledger
CREATE OR REPLACE FUNCTION loyalty_ledger_immutable() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'LoyaltyLedger is append-only: % not allowed', TG_OP;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER loyalty_ledger_immutable
  BEFORE UPDATE OR DELETE ON "LoyaltyLedger"
  FOR EACH ROW EXECUTE FUNCTION loyalty_ledger_immutable();

CREATE TABLE "Voucher" (
    "id" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "publicToken" TEXT NOT NULL,
    "kind" "VoucherKind" NOT NULL,
    "productId" TEXT NOT NULL,
    "status" "VoucherStatus" NOT NULL DEFAULT 'PENDING_PAYMENT',
    "ownerCustomerId" TEXT,
    "purchasedTicketId" TEXT,
    "expiresAt" TIMESTAMP(3),
    "redeemedTicketId" TEXT,
    "transferredOnce" BOOLEAN NOT NULL DEFAULT false,
    "priceTtcSnapshot" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Voucher_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Voucher_codeHash_key" ON "Voucher"("codeHash");
CREATE UNIQUE INDEX "Voucher_publicToken_key" ON "Voucher"("publicToken");
CREATE INDEX "Voucher_ownerCustomerId_status_idx" ON "Voucher"("ownerCustomerId", "status");
CREATE INDEX "Voucher_status_expiresAt_idx" ON "Voucher"("status", "expiresAt");
CREATE INDEX "Voucher_publicToken_idx" ON "Voucher"("publicToken");
ALTER TABLE "Voucher" ADD CONSTRAINT "Voucher_productId_fkey"
  FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Voucher" ADD CONSTRAINT "Voucher_ownerCustomerId_fkey"
  FOREIGN KEY ("ownerCustomerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "VoucherTransfer" (
    "id" TEXT NOT NULL,
    "voucherId" TEXT NOT NULL,
    "fromCustomerId" TEXT NOT NULL,
    "toPhone" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "status" "VoucherTransferStatus" NOT NULL DEFAULT 'PENDING',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "acceptedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "VoucherTransfer_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "VoucherTransfer_tokenHash_key" ON "VoucherTransfer"("tokenHash");
CREATE INDEX "VoucherTransfer_voucherId_status_idx" ON "VoucherTransfer"("voucherId", "status");
CREATE INDEX "VoucherTransfer_toPhone_status_idx" ON "VoucherTransfer"("toPhone", "status");
ALTER TABLE "VoucherTransfer" ADD CONSTRAINT "VoucherTransfer_voucherId_fkey"
  FOREIGN KEY ("voucherId") REFERENCES "Voucher"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "VoucherTransfer" ADD CONSTRAINT "VoucherTransfer_fromCustomerId_fkey"
  FOREIGN KEY ("fromCustomerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "BirthdaySend" (
    "id" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "BirthdaySend_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "BirthdaySend_customerId_year_key" ON "BirthdaySend"("customerId", "year");
ALTER TABLE "BirthdaySend" ADD CONSTRAINT "BirthdaySend_customerId_fkey"
  FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Payment" ADD COLUMN IF NOT EXISTS "voucherId" TEXT;
CREATE INDEX IF NOT EXISTS "Payment_voucherId_idx" ON "Payment"("voucherId");
DO $$ BEGIN
  ALTER TABLE "Payment" ADD CONSTRAINT "Payment_voucherId_fkey"
    FOREIGN KEY ("voucherId") REFERENCES "Voucher"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

INSERT INTO "MessageTemplate" ("id", "key", "body", "active", "createdAt", "updatedAt") VALUES
  ('tmpl_loyalty_reward', 'loyalty.reward', 'Félicitations ! Vous avez gagné {{count}} bon(s) buffet. Valable jusqu''au {{expires}}.', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('tmpl_voucher_gift', 'voucher.gift', '{{from}} vous offre un bon buffet. Accepter : {{link}} (expire dans 7 jours).', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('tmpl_voucher_expiry', 'voucher.expiry_reminder', 'Rappel : votre bon buffet expire le {{expires}}. Présentez votre QR à la caisse.', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('tmpl_birthday', 'birthday', 'Joyeux anniversaire {{name}} ! Une petite attention vous attend chez {{restaurant}}.', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT DO NOTHING;
