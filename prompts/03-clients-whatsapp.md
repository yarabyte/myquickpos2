# Lot 3 : WhatsApp (WasenderAPI) à débit limité, inscription client, CRM

## Rôle

Développeur senior intégrations et anti-abus. Vérifie la documentation à jour de WasenderAPI (https://wasenderapi.com) avant d'écrire le client HTTP. Plan d'abord.

## Modèle de données

`Customer` (id, customerNumber unique `MQ-00001` via séquence, phone E.164 unique, firstName, lastName, birthDay, birthMonth, source, tags, createdAt, anonymizedAt?), `Consent` (customerId, type LOYALTY/MARKETING, granted, version, at, source), `MessageTemplate`, `OutboundMessage` (to, templateKey, variables, priority 0-9, status QUEUED/SENDING/SENT/DELIVERED/READ/FAILED/CANCELLED, attempts, nextAttemptAt, providerId, error), `InboundEvent` (providerEventId unique, type, payload).

## WhatsApp : file à débit limité (cœur du lot)

1. Client `WasenderClient` typé (Zod sur les réponses), timeouts, aucune clé dans les logs.
2. Worker pg-boss **unique** (singleton, `teamSize: 1`) : token bucket persistant en base, `ratePerMinute` configurable dans l'admin (défaut prudent sous la limite du plan Pro), délai aléatoire 3 à 8 s entre messages, priorités (OTP 9 > transactionnel 7 > fidélité 5 > campagne 1), plage horaire pour les campagnes, plafond quotidien.
3. Réessais exponentiels ; sur 429 ou session déconnectée : **pause automatique** de la file + alerte admin (bannière + message au numéro admin quand la session revient).
4. Webhook `/api/webhooks/wasender` : vérification du secret/signature, idempotence, mise à jour des statuts, STOP/ARRÊT → retrait du consentement marketing immédiat.
5. Écran admin WhatsApp : état de la session, débit, file (en attente, échecs, pause/reprise), journal.

## Inscription et espace client `/c` (mobile first, < 100 Ko JS)

1. Parcours : téléphone → OTP WhatsApp → prénom, nom, anniversaire (jour/mois), consentements séparés (non pré-cochés) → numéro client + QR code. Moins d'une minute.
2. QR code client : contenu = jeton opaque signé (HMAC, rotation possible), pas le téléphone. Écran plein écran luminosité max.
3. Espace : carte fidélité, mes bons (placeholder lot 4), historique, préférences de consentement, suppression du compte (anonymisation).
4. Session client 90 jours.

## CRM back-office et salle

- Liste clients (recherche, filtres, étiquettes, export CSV réservé ADMIN et audité), fiche client avec stats.
- Tablette et caisse : identification par scan QR (`QrScanner` en dynamic import, BarcodeDetector puis repli zxing), numéro client, ou nom (≥ 2 lettres, résultats limités, téléphone masqué). Création express (nom + téléphone) → message WhatsApp d'activation.

## Sécurité

Anti-énumération sur OTP et recherche ; recherche client réservée au staff authentifié, rate limit ; téléphone toujours masqué hors fiche (`+237 6•• •• 12 34`) ; export audité ; templates échappés ; consentement marketing vérifié au moment de l'envoi (pas seulement à la mise en file).

## Tests

- Unit : token bucket (fake timers : jamais plus de N/min, même sous rafale), priorités, backoff, parsing STOP, génération du numéro client, signature QR.
- Intégration (MSW pour WasenderAPI) : 500 messages en file → débit respecté ; 429 → pause + alerte ; webhook signature invalide → 401 ; webhook rejoué → ignoré ; message marketing à un client ayant retiré son consentement → annulé.
- E2E mobile : inscription complète, QR affiché ; tablette scanne (QR injecté) et associe le client ; suppression de compte.

## Critères d'acceptation

Aucun chemin d'envoi WhatsApp qui contourne la file. Checklist OWASP.
