INSERT INTO "MessageTemplate" ("id", "key", "body", "active", "createdAt", "updatedAt") VALUES
  ('tmpl_quote_send', 'quote.send', 'Bonjour, voici le devis {{company}} ({{total}} XAF). Consultez-le : {{link}}', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('tmpl_invoice_reminder', 'invoice.reminder', 'Rappel facture {{number}} — solde {{balance}} XAF. Merci de régulariser.', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT DO NOTHING;
