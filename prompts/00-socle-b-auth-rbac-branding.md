# Lot 0b : Authentification OTP WhatsApp et PIN, RBAC, audit, branding, installation

## Rôle

Expert sécurité applicative et Next.js. Plan d'abord (modèle de données, flux, menaces), puis TDD sur la logique sensible.

## Modèle de données (Prisma)

- `User` (id uuid, phone E.164 unique, firstName, lastName, role enum WAITER/CASHIER/MANAGER/ADMIN, pinHash?, isActive, failedPinCount, lockedUntil?, createdAt, deletedAt?)
- `Customer` (préparé pour le lot 3, même logique OTP)
- `OtpChallenge` (id, phone, codeHash, purpose enum STAFF_LOGIN/CUSTOMER_LOGIN/CUSTOMER_SIGNUP, attempts, expiresAt, consumedAt?, ip, createdAt)
- `Device` (id, name, kind TABLET/POS, tokenHash, isActive, lastSeenAt)
- `Session` (géré par Better Auth), `RecoveryCode` (userId, codeHash, usedAt?)
- `ElevationToken` (id, managerId, action, entityId, amount?, expiresAt, usedAt?)
- `Settings` : branding (name, logoUrl, logoMonoUrl, primary, secondary, accent), company (legalName, niu, rccm, address, phone, taxRegime), vatRate (basis points, défaut 1925), receiptFooter, invoicePrefix, customerNumberPrefix (défaut "MQ"), installCompletedAt?

## Tâches

1. **Service OTP** (`server/services/otp.ts`) : `requestOtp(phone, purpose, ip)` et `verifyOtp(phone, code, purpose)` selon la règle 10 (hachage + pepper, TTL 5 min, 3 essais, renvoi 60 s, limites par numéro et IP, réponse neutre). Envoi via une interface `WhatsAppSender` (implémentation réelle au lot 3, ici file pg-boss priorité max + stub en dev qui logge le code masqué).
2. **Better Auth** avec plugin phone number branché sur ce service, sessions cookie sécurisées, durée 12 h staff / 90 j client, révocation.
3. **Écran de connexion staff** `/login` : saisie téléphone (+237 par défaut, masque) → code OTP 6 cases (autocomplete `one-time-code`, collage, minuteur de renvoi) → redirection selon rôle. Option « Code de secours » pour l'admin.
4. **Appareils** : l'admin enregistre une tablette ou la caisse (QR code d'appairage à usage unique, 10 min) → jeton d'appareil en cookie HttpOnly longue durée.
5. **PIN** : `PinPad` (shadcn, touches 64 px, masque, effacement), `verifyPin(deviceId, userId|pin)`. Sur un appareil enregistré, la serveuse tape seulement son PIN (identification par PIN unique par instance, vérification argon2 sur la liste des utilisateurs actifs de l'appareil, avec limitation). Verrouillage après 5 échecs, auto-lock après inactivité configurable.
6. **RBAC** `lib/rbac.ts` : enum `Permission` exhaustif (order.create, order.voidLine, discount.apply, discount.approve, payment.collect, payment.refund, cash.open, cash.close, company.manage, invoice.issue, settings.manage, user.manage, campaign.send, stats.view…), matrice par rôle, helpers `requirePermission()` pour Server Actions et routes. Wrapper `action()` (next-safe-action ou maison) qui enchaîne Zod → session → permission → service → audit.
7. **Validation manager** : `ManagerApprovalDialog` + service `requestElevation(action, entityId, amount, managerPin)` → `ElevationToken` 60 s usage unique, vérifié et consommé par l'action sensible.
8. **Audit** `lib/audit.ts` : `audit({ actor, approver?, device, ip, action, entity, before, after, reason })`. Écran admin de consultation filtrable (lecture seule).
9. **Branding** : page admin Paramètres (nom, logo avec upload sécurisé + génération version monochrome pour ticket, 3 couleurs avec aperçu live et contrôle contraste), injection des variables CSS côté serveur (voir règle 30), manifest dynamique.
10. **Assistant d'installation** `/setup` (accessible seulement si `installCompletedAt` est null, verrou en base) : téléphone admin vérifié par OTP, nom, logo, couleurs, infos entreprise, TVA ; génère et affiche une fois 10 codes de secours (téléchargement .txt).
11. **Script de secours** `pnpm admin:reset --phone +237…` exécutable depuis le terminal Coolify : réactive l'admin et régénère les codes de secours (audité).

## Tests (obligatoires, écris-les d'abord pour 1, 5, 6, 7)

- Unit : génération/hachage OTP, expiration (fake timers), compteur d'essais, matrice RBAC complète (snapshot + cas refusés), jeton d'élévation (expiré, réutilisé, mauvaise action, mauvais montant).
- Intégration : réponse identique numéro connu/inconnu ; 6e demande OTP → 429 ; PIN sur appareil non enregistré → refus ; 5 PIN faux → verrou + audit ; action `discount.apply` sans jeton → 403 + audit ; `/setup` inaccessible après installation.
- Test « deny by default » : parcourt toutes les Server Actions exportées et échoue si une n'a pas de permission déclarée.
- E2E : connexion admin par OTP (code récupéré via le stub), appairage tablette, connexion PIN, verrouillage auto ; axe sans violation sur `/login`.

## Critères d'acceptation

Aucun mot de passe ni e-mail dans le code. Tous les tests passent. Checklist OWASP (A01, A02, A07, A09 détaillés).
