# Lot 4 : Fidélité « X buffets achetés, Y offerts », bons prépayés, cadeaux WhatsApp, anniversaires

## Rôle

Développeur senior, attention maximale à l'intégrité financière (pas de double crédit, pas de double usage). TDD sur le domaine.

## Modèle de données

`LoyaltyRule` (versionnée : x, y, eligibleProductIds, rewardValidityDays, countMode PER_COVER/PER_VISIT, countVouchers bool, activeFrom), `LoyaltyLedger` (append-only : customerId, delta, reason PURCHASE/REWARD_ISSUED/ADJUSTMENT, ticketId?, ruleVersion), `Voucher` (id, codeHash, publicToken opaque, kind PREPAID/LOYALTY_REWARD, productId, status PENDING_PAYMENT/ACTIVE/TRANSFER_PENDING/REDEEMED/EXPIRED/CANCELLED, ownerCustomerId, purchasedTicketId?, expiresAt, redeemedTicketId?, transferredOnce bool), `VoucherTransfer` (voucherId, fromCustomerId, toPhone, tokenHash, status, expiresAt, acceptedBy?).

## Domaine pur (TDD)

- `loyaltyProgress(ledger, rule)` et `creditsFromTicket(ticket, rule)` (par couvert ou par visite, bons comptés ou non).
- `shouldIssueReward(balance, rule)`, gestion du changement de règle (compteurs conservés, nouvelle règle pour les nouveaux achats).
- `voucherState(voucher, now)` : machine à états complète.

## Tâches

1. Admin : paramétrage de la règle (aperçu « 5 achetés, 1 offert »), validité par défaut des bons prépayés (par formule), prix des bons.
2. Crédit automatique à l'encaissement si client associé (dans la même transaction que le ticket) ; récompense émise = `Voucher LOYALTY_REWARD` + WhatsApp (si consentement fidélité).
3. Vente de bons prépayés à la caisse : paiement **espèces**, N bons créés, ticket imprimé. Variante : réservation depuis `/c` (`PENDING_PAYMENT`, QR de réservation, expiration 48 h, encaissée par scan à la caisse).
4. Offrir un bon depuis `/c` : numéro de l'ami + message → `VoucherTransfer` + WhatsApp avec lien signé `/c/gift/<token>` (expire 7 j) → l'ami s'inscrit ou se connecte par OTP → acceptation transactionnelle. **Un seul transfert**. Annulation possible par l'offrant tant que non accepté.
5. Utilisation : scan du QR à la caisse ou tablette → ligne buffet à 0 XAF, paiement `VOUCHER`. Message clair si expiré/utilisé.
6. Jobs : rappel J-7 avant expiration, expiration quotidienne, **anniversaires** chaque jour à l'heure configurée (Africa/Douala, consentement marketing, une fois par an, template personnalisable).
7. Manager : ajustement fidélité et prolongation de bon (motif obligatoire, audité).
8. Comptabilité : distinction encaissement de bons (produit constaté d'avance) vs CA reconnu à l'utilisation (exposé pour le lot 6).

## Sécurité

Codes et liens opaques ≥ 128 bits, seuls les hash stockés ; utilisation et transfert avec `SELECT … FOR UPDATE` ; acceptation d'un cadeau uniquement par le numéro destinataire vérifié par OTP ; rate limit sur `/c/gift/*` ; pas de fuite du statut d'un bon à un tiers non authentifié ; ledger append-only.

## Tests

- Unit : progression, changement de règle, modes de comptage, machine à états du bon (toutes transitions valides et invalides).
- Intégration : 2 utilisations simultanées du même bon → 1 succès ; 2 acceptations simultanées du cadeau → 1 succès ; transfert d'un bon déjà transféré → refus ; acceptation par un autre numéro que le destinataire → refus ; crédit fidélité non dupliqué en cas de rejeu de synchro ; anniversaire non envoyé 2 fois la même année ; aucun envoi sans consentement.
- E2E : client achète 5 buffets (5 tickets), reçoit sa récompense, l'utilise ; achat de 2 bons à la caisse, un offert à un ami (mobile), ami l'accepte et l'utilise.

## Critères d'acceptation

Aucun scénario de double usage possible. Checklist OWASP (A01, A04, A08 détaillés).
