# Lot 0a : Initialisation du projet, qualité et CI

> Colle ce prompt dans Cursor (mode Agent). Les règles `.cursor/rules` sont chargées automatiquement.

## Rôle

Agis comme un architecte logiciel senior (20+ ans). Avant de coder, présente un plan en 10 lignes maximum, attends ma validation, puis exécute étape par étape en lançant les vérifications.

## Objectif

Créer le squelette de **MyQuickPOS** prêt pour la production : Next.js App Router + TypeScript strict + Tailwind + shadcn/ui + Prisma/PostgreSQL + outillage de tests et de sécurité.

## Tâches

1. Initialise avec `pnpm create next-app` (App Router, TS, Tailwind, ESLint, `src/`, alias `@/*`). Vérifie les dernières versions stables.
2. `tsconfig` : `strict`, `noUncheckedIndexedAccess`, `noImplicitOverride`, `exactOptionalPropertyTypes`.
3. ESLint (config Next + `@typescript-eslint/strict` + `eslint-plugin-security` + `no-console`), Prettier, `lint-staged` + Husky (pre-commit : lint + typecheck des fichiers modifiés ; pre-push : tests unitaires).
4. `src/lib/env.ts` : validation Zod de toutes les variables (`DATABASE_URL`, `AUTH_SECRET`, `OTP_PEPPER`, `WASENDER_API_KEY`, `WASENDER_WEBHOOK_SECRET`, `APP_URL`, `S3_*` pour sauvegardes). Crash au démarrage si invalide. `.env.example` sans valeurs.
5. Prisma : schéma initial vide + `Settings` (singleton), `AuditLog` (append-only), `SyncOperation`. Migration SQL ajoutant un trigger qui interdit UPDATE/DELETE sur `AuditLog`.
6. shadcn/ui init (style `new-york`, base `zinc`, CSS variables). Installe : button, input, label, card, dialog, sheet, dropdown-menu, table, tabs, badge, skeleton, sonner, form, select, separator, tooltip, avatar, scroll-area, command.
7. `next.config.ts` : en-têtes de sécurité (CSP avec nonce via `middleware.ts`, HSTS, nosniff, Referrer-Policy, Permissions-Policy `camera=(self)`, frame-ancestors none), `poweredByHeader: false`, `output: 'standalone'`.
8. Logger `pino` avec `redact` (téléphone partiel, otp, pin, token, cookie).
9. Tests : Vitest (+ coverage v8, seuils de la règle 20), Testing Library, `fast-check`, MSW, Playwright (projets tablet, desktop, mobile) + `@axe-core/playwright`. Un test exemple par niveau.
10. Base de test : helper `tests/helpers/db.ts` (PostgreSQL via Testcontainers, migrations appliquées, reset par transaction).
11. CI GitHub Actions : install → typecheck → lint → `pnpm audit --audit-level=high` → tests unitaires → intégration (service postgres) → e2e → build. Cache pnpm.
12. Coolify : `nixpacks.toml` (ou réglages documentés) avec deux processus : `web` (`pnpm start`) et `worker` (`pnpm worker`), commande de pré-déploiement `prisma migrate deploy`. Healthcheck `GET /api/health` (DB ping, sans info sensible).
13. `README.md` : démarrage local, scripts, variables, déploiement Coolify.

## Tests attendus

- `env.test.ts` : variables manquantes ou invalides font échouer.
- Intégration : un UPDATE sur `AuditLog` lève une erreur.
- E2E : `/api/health` répond 200 ; en-têtes de sécurité présents sur `/`.

## Critères d'acceptation

`pnpm typecheck && pnpm lint && pnpm test && pnpm test:int && pnpm test:e2e && pnpm build` passent. Fournis la checklist OWASP de fin de tâche.
