# Lot 1 : Catalogue, tablette serveuse, caisse, comptoir bar, impression ESC/POS

## Rôle

Développeur senior spécialiste des systèmes de caisse. Plan d'abord. La logique de calcul est pure, dans `server/domain`, écrite en TDD.

## Modèle de données

`Category`, `Product` (priceTtc Int XAF, vatRateBp, kind STANDARD/BUFFET, outlet SALLE/BAR/BOTH, isAvailable, sortOrder), `ProductOption`, `Zone`, `Table` (number, seats, status FREE/OCCUPIED/BILL_REQUESTED), `Order` (id uuid client, tableId?, outlet, covers, waiterId, customerId?, companyId?, status OPEN/SENT/PAID/VOID, version), `OrderLine` (qty, unitPrice figé, options JSON, comment, status, sentAt, voidedBy?, voidReason?), `Discount`, `CashSession` (openedBy, openingFloat, closedBy?, countedCash?, variance?), `Ticket` (fiscalNumber séquence sans trou, provisionalNumber?, totals HT/TVA/TTC, immuable), `Payment` (method CASH/CARD/ORANGE_MONEY/MTN_MOMO/VOUCHER/LOYALTY/COMPANY_ACCOUNT, amount, reference?, idempotencyKey unique).

## Domaine pur (TDD, 100 % branches)

- `computeOrderTotals(lines, discounts, vatRates)` : TTC → HT/TVA par taux, arrondi XAF à l'unité, somme exacte.
- `applyDiscount` (pourcentage ou montant, ligne ou addition, jamais négatif).
- `splitBill` (parts égales avec répartition du reste, par article, montant libre) : propriété `somme des parts = total`.
- `computeChange(amountDue, cashGiven)`.
- `canTransition(orderStatus, action)` (machine à états).

## Écrans

1. **Admin catalogue** : CRUD catégories/produits/options/zones/tables, réordonnancement par glisser-déposer, bascule disponibilité. Modification de prix auditée.
2. **Tablette `/salle`** (paysage et portrait, voir `docs/design/design-system.md` §3.1) : verrouillage PIN → plan de salle (`TableGrid`, couleurs d'état) → commande : catégories en onglets, `ProductTile` larges, recherche, panneau commande à droite (portrait : sheet en bas), options en dialog, commentaire, envoi à la caisse, transfert et fusion de tables, « addition demandée ». Annulation d'une ligne envoyée → `ManagerApprovalDialog`. Verrouillage après envoi.
3. **Caisse `/caisse`** : ouverture de session (fond de caisse) ; colonne gauche tables/commandes en temps réel (SSE) avec alerte addition demandée ; centre détail + remises ; droite `PaymentPad` (montants rapides 1 000/2 000/5 000/10 000 XAF, paiement mixte, références OM/MoMo/CB obligatoires, rendu monnaie en très grand). Partage d'addition. Raccourcis clavier documentés (F1 espèces, F2 OM…).
4. **Comptoir bar** : onglet « Comptoir », vente directe sans table, comptes bar nommés.
5. **Clôture** : rapport X à la demande, rapport Z (par moyen de paiement, remises, annulations, TVA), comptage espèces et écart, impression.
6. **Agent d'impression** `apps/print-agent` (Node, TypeScript) : WebSocket local authentifié par jeton d'appareil, rendu ESC/POS 80 mm (logo mono, en-tête légal, lignes, totaux, TVA, paiements, n° client + fidélité, QR d'inscription), DUPLICATA, ouverture tiroir, imprimante TCP 9100 ou USB, file locale si imprimante indisponible. Installation documentée (service Windows/Linux).

## Sécurité

Permissions par action (une serveuse ne peut pas encaisser) ; prix toujours recalculés côté serveur (jamais confiance au prix envoyé par le client) ; `Ticket` immuable (trigger) ; paiement idempotent ; numéro fiscal par séquence PostgreSQL dans la transaction ; remise/annulation/offert/remboursement avec jeton manager + audit ; agent d'impression n'écoute que sur 127.0.0.1.

## Tests

- Unit : tout le domaine ci-dessus + machine à états.
- Intégration : encaissement complet (totaux, ticket, paiements, audit) ; prix falsifié ignoré ; serveuse → `payment.collect` 403 ; double soumission paiement (même clé) → un seul paiement ; deux clôtures simultanées → une seule ; numérotation sans trou sous concurrence (10 encaissements parallèles).
- E2E : serveuse ouvre table 5, ajoute 2 buffets + boissons, envoie ; caissier voit la commande < 2 s, paie en mixte espèces + MoMo, ticket généré ; annulation de ligne refusée sans PIN manager, acceptée avec ; vente comptoir ; rapport Z cohérent. Projets tablet et desktop. Axe sans violation.

## Critères d'acceptation

Prise de commande en 3 touches par article, ajout < 200 ms (optimiste). Tous les tests passent. Checklist OWASP.
