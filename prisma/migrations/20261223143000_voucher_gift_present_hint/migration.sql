-- Consigne du bon cadeau WhatsApp : présenter le code en salle.
UPDATE "MessageTemplate"
SET
  "body" = replace(
    "body",
    'Scannez le QR ou présentez ce code en salle.',
    'Présentez ce code à la serveuse ou au serveur.'
  ),
  "updatedAt" = CURRENT_TIMESTAMP
WHERE "key" = 'voucher.gift'
  AND "body" LIKE '%Scannez le QR ou présentez ce code en salle.%';
