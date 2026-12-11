-- Support WhatsApp image messages (gift QR, campaigns, etc.)
ALTER TABLE "OutboundMessage" ADD COLUMN "imageUrl" TEXT;

-- Gift template: invite to scan the QR image delivered with the message
UPDATE "MessageTemplate"
SET
  "body" = '{{from}} vous offre un bon buffet{{toGreeting}}. Scannez le QR pour l''accepter (valable 7 jours).',
  "updatedAt" = CURRENT_TIMESTAMP
WHERE "key" = 'voucher.gift';
