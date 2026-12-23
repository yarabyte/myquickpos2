-- Horodatage d'utilisation des bons + réparation des bons déjà consommés
-- mais restés ACTIVE parce que l'encaissement n'a pas renvoyé le jeton.

ALTER TABLE "Voucher" ADD COLUMN "redeemedAt" TIMESTAMP(3);

UPDATE "Voucher" AS v
SET
  status = 'REDEEMED',
  "redeemedTicketId" = t.id,
  "redeemedAt" = t."createdAt",
  "updatedAt" = CURRENT_TIMESTAMP
FROM "OrderLine" AS ol
JOIN "Order" AS o ON o.id = ol."orderId"
JOIN "Ticket" AS t ON t."orderId" = o.id
WHERE ol.status <> 'VOIDED'
  AND (ol.options ->> 'voucherPublicToken') = v."publicToken"
  AND o.status = 'PAID'
  AND v.status IN ('ACTIVE', 'TRANSFER_PENDING');

UPDATE "Voucher" AS v
SET "redeemedAt" = t."createdAt"
FROM "Ticket" AS t
WHERE v."redeemedTicketId" = t.id
  AND v.status = 'REDEEMED'
  AND v."redeemedAt" IS NULL;
