# Audit de sécurité MyQuickPOS — Lot 7

**Date :** 2026-03-09  
**Périmètre :** code applicatif `src/`, Prisma, offline/PWA, dépendances, configuration.  
**Méthode :** revue statique (OWASP Top 10 + ASVS L2 ciblé).  
**Statut :** corrections étape 2 appliquées (voir journal ci-dessous).

---

## Synthèse exécutive

Contrôles solides en ligne (OTP haché, RBAC `createAction`, file WhatsApp unique, verrous paiements/bons/factures, en-têtes HTTP, redaction logs).  
Écarts majeurs sur synchro hors ligne, rate limiting mémoire et IP Better Auth — **corrigés**. Résiduels acceptés : CSP `style-src 'unsafe-inline'` (styles runtime), `effect` via Prisma (surveillance Dependabot).

| Gravité  | Ouverts initiaux | Corrigés | Résiduels              |
| -------- | ---------------- | -------- | ---------------------- |
| Critique | 2                | 2        | 0                      |
| Haute    | 4 (+H5 deps)     | 4        | H5 (upstream)          |
| Moyenne  | 8                | 7        | M5 CSP styles          |
| Basse    | 5                | 1 (B3)   | B1,B2,B4,B5 documentés |

---

## Journal des correctifs

| ID  | Correctif                                                            | Preuve                                                     |
| --- | -------------------------------------------------------------------- | ---------------------------------------------------------- |
| C1  | `order.voidLine` sync exige `managerPinProof` + audit refus          | `sync.ts` + test intégration                               |
| C2  | PIN hors Dexie (vault mémoire) ; `SyncOperation` rédigé `[REDACTED]` | `outbox.ts`, `elevation-pin-vault.ts`, `redactSyncPayload` |
| H1  | PIN manager limité aux `DeviceUser` MANAGER/ADMIN (+ éphémère)       | `assertManagerPin`, `requestElevation`                     |
| H2  | `userId` / `waiterId` / openedBy / closedBy liés à l’appareil        | `assertUserOnDevice`                                       |
| H3  | `rate-limiter-flexible` + table `RateLimiterFlexible`                | `lib/rate-limit.ts`, migration lot7                        |
| H4  | Better Auth `sendOTP` utilise IP réelle via `headers()`              | `lib/auth.ts`                                              |
| H5  | Dépendance `effect` — suivi Dependabot / upgrade Prisma              | non patchable app                                          |
| M1  | Allowlist CI des actions hors `createAction`                         | `deny-by-default.test.ts`                                  |
| M2  | `elevationActionSchema` enum fermé                                   | `actions/elevation.ts`                                     |
| M3  | Rate limit webhook + 500 sur erreur interne                          | `webhooks/wasender/route.ts`                               |
| M4  | Webhook Zod `.strict()` + payload whitelist                          | `wasender-webhook.ts`                                      |
| M5  | CSP styles — **résiduel** (Tailwind / styles runtime)                | documenté                                                  |
| M6  | Middleware cookie-only documenté                                     | `middleware.ts`                                            |
| M7  | Rate limit PIN device + IP                                           | `actions/pin.ts`                                           |
| M8  | `adjustLoyalty` Serializable + `FOR UPDATE`                          | `loyalty.ts`                                               |
| B3  | Origin sur bootstrap offline                                         | `offline/bootstrap/route.ts`                               |

---

## Tableau des risques (historique)

| ID    | Risque                                           | Gravité  | État                  |
| ----- | ------------------------------------------------ | -------- | --------------------- |
| C1    | Synchro `order.voidLine` sans validation manager | Critique | **Corrigé**           |
| C2    | PIN manager en clair outbox / SyncOperation      | Critique | **Corrigé**           |
| H1    | `assertManagerPin` tous les managers             | Haute    | **Corrigé**           |
| H2    | userId / waiterId non liés appareil              | Haute    | **Corrigé**           |
| H3    | Rate limiting mémoire                            | Haute    | **Corrigé**           |
| H4    | Better Auth IP `0.0.0.0`                         | Haute    | **Corrigé**           |
| H5    | `effect` via Prisma                              | Haute    | **Ouvert** (upstream) |
| M1–M8 | Voir journal                                     | Moyenne  | M5 résiduel           |
| B1–B5 | Voir audit initial                               | Basse    | B3 corrigé            |

---

## Checklist OWASP Top 10 (après correctifs)

| Id  | Thème            | État                                         |
| --- | ---------------- | -------------------------------------------- |
| A01 | Contrôle d’accès | **OK** — synchro device-bound + void élevé   |
| A02 | Crypto           | **OK** — PIN non persisté hors transit HTTPS |
| A03 | Injection        | **OK**                                       |
| A04 | Conception       | **OK** — rate limit PG ; OTP IP réelle       |
| A05 | Configuration    | **Partiel** — CSP styles ; deps effect       |
| A07 | Auth             | **OK**                                       |
| A08 | Intégrité        | **OK** — webhook 5xx + rate limit            |
| A09 | Journalisation   | **OK**                                       |
| A10 | SSRF             | **Non concerné**                             |

---

## Livrables Lot 7 restants

- [x] `docs/recette.md`
- [x] `docs/coolify-checklist.md`
- [x] `pnpm backup:verify` (`scripts/backup-verify.ts`)
- [x] CI stubs ZAP / k6 (`.github/workflows/security-scan.yml`, `load/k6-smoke.js`)
