-- Code lisible sous le QR des bons + validité 30 jours.
ALTER TABLE "Voucher" ADD COLUMN "displayCode" TEXT;

UPDATE "Voucher"
SET "displayCode" = upper(
  substr(md5(id || ':' || "publicToken"), 1, 4)
  || '-'
  || substr(md5("publicToken" || ':' || id), 1, 4)
)
WHERE "displayCode" IS NULL;

ALTER TABLE "Voucher" ALTER COLUMN "displayCode" SET NOT NULL;

CREATE UNIQUE INDEX "Voucher_displayCode_key" ON "Voucher"("displayCode");

ALTER TABLE "Settings" ALTER COLUMN "prepaidVoucherValidityDays" SET DEFAULT 30;

UPDATE "Settings"
SET "prepaidVoucherValidityDays" = 30
WHERE "prepaidVoucherValidityDays" = 90;

UPDATE "MessageTemplate"
SET
  "body" = 'Bonjour{{toGreeting}}.
{{from}} vous offre un buffet.

Code du bon : {{code}}
Valable 1 mois.

Scannez le QR ou présentez ce code en salle.',
  "updatedAt" = CURRENT_TIMESTAMP
WHERE "key" = 'voucher.gift';
