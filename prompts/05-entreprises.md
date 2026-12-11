# Lot 5 : Entreprises : devis, réservations, acomptes, factures, paiements partiels, relances

## Rôle

Développeur senior en facturation. Les documents émis sont immuables ; correction par avoir uniquement.

## Modèle de données

`Company` (legalName, niu, address, paymentTermsDays, creditLimit?), `CompanyContact` (name, phone, email?), `Quote` + `QuoteLine` (status DRAFT/SENT/ACCEPTED/REFUSED/EXPIRED, validUntil, version), `Reservation` (date, slot, covers, zone/tables, quoteId, status), `Invoice` (number séquence annuelle `PREFIX-2027-0001`, type DEPOSIT/FINAL/GROUPED/CREDIT_NOTE, issueDate, dueDate, totals, status ISSUED/PARTIALLY_PAID/PAID/OVERDUE/CANCELLED, immuable), `InvoiceLine`, `InvoicePayment` (amount, method, reference, paidAt, receiptNumber, idempotencyKey), `Reminder` (invoiceId, channel, scheduledFor, sentAt, status).

## Domaine pur (TDD)

`invoiceBalance(invoice, payments, creditNotes)`, `invoiceStatus(…, now)`, `depositAmount(total, pct)`, `finalInvoice(total, depositsPaid)`, `agingBuckets(invoices, now)` (0-30, 31-60, > 60), `reminderSchedule(dueDate, offsets)`.

## Tâches

1. CRUD entreprises et contacts, fiche avec historique et solde dû.
2. Devis : éditeur de lignes (buffets, menus, boissons, extras), PDF (react-pdf, branding), envoi WhatsApp (via la file) avec lien signé de consultation, acceptation → réservation.
3. Planning des réservations (jour/semaine/mois, mobile lisible) ; le jour J, conversion en commande de salle.
4. Facture d'acompte, facture de solde (déduit les acomptes), **facture groupée** des additions « compte entreprise » sur une période.
5. Encaissements partiels multiples jusqu'au solde, reçu PDF par versement, avoir pour annuler.
6. Tableau des impayés (balance âgée, total par entreprise, export CSV).
7. Relances automatiques (offsets configurables, par défaut J+0, J+7, J+15) par WhatsApp (et e-mail si configuré), relance manuelle, historique ; arrêt automatique dès le paiement complet.
8. Plafond d'encours : alerte à la caisse lors d'une mise en compte entreprise.

## Sécurité

Permissions `company.manage`, `invoice.issue`, `invoice.collect` réservées manager/admin ; facture et avoir immuables (trigger) ; numérotation sans trou en transaction ; liens de devis signés, expirants, lecture seule ; paiement partiel idempotent ; montant payé jamais supérieur au solde (contrôle serveur + contrainte) ; PDF générés côté serveur, pas d'injection de contenu utilisateur non échappé.

## Tests

- Unit : tous les calculs, statuts et la balance âgée (dates contrôlées).
- Intégration : cycle complet devis → acompte 30 % → paiement 2 fois → solde → payé ; trop-perçu refusé ; modification d'une facture émise refusée ; avoir correct ; facture groupée = somme exacte des additions ; relances planifiées puis annulées après paiement ; numérotation concurrente.
- E2E desktop : création devis, PDF téléchargé, acceptation, facture de solde, paiement partiel OM puis espèces.

## Critères d'acceptation

Cohérence comptable vérifiée par tests. Checklist OWASP.
