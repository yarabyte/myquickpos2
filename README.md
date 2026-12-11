# MyQuickPOS

Application de gestion de restaurant (buffets, carte, caisse, fidélité WhatsApp).  
Une instance par restaurant, déployée sur VPS via **Coolify** (Nixpacks).

## Prérequis

- Node.js 22+, pnpm 9+
- PostgreSQL 16+ (local ou Docker)
- Docker (recommandé pour les tests d’intégration via Testcontainers)

## Démarrage local

```bash
cp .env.example .env
# Renseigner DATABASE_URL, AUTH_SECRET, OTP_PEPPER (≥32 car.), Wasender, APP_URL, S3_*

pnpm install
pnpm db:migrate:dev
pnpm dev
```

Healthcheck : [http://localhost:3000/api/health](http://localhost:3000/api/health)

## Scripts

| Script                              | Description                                           |
| ----------------------------------- | ----------------------------------------------------- |
| `pnpm dev`                          | Serveur de développement                              |
| `pnpm build` / `pnpm start`         | Build et run production                               |
| `pnpm worker`                       | Processus worker (jobs pg-boss — stub pour l’instant) |
| `pnpm typecheck`                    | TypeScript strict                                     |
| `pnpm lint`                         | ESLint                                                |
| `pnpm test`                         | Tests unitaires + couverture                          |
| `pnpm test:int`                     | Tests d’intégration (PostgreSQL)                      |
| `pnpm test:e2e`                     | Playwright (tablet / desktop / mobile)                |
| `pnpm test:all`                     | unit + int + e2e                                      |
| `pnpm db:migrate`                   | `prisma migrate deploy`                               |
| `pnpm db:migrate:dev`               | Migration interactive                                 |
| `pnpm admin:reset -- --phone +237…` | Réactive l’admin + régénère codes de secours          |

Première visite : `/setup` (si `installCompletedAt` est null), puis `/login`.

WhatsApp : `WASENDER_API_KEY` (+ `WASENDER_WEBHOOK_SECRET`) suffit pour les envois si la session existe déjà sur Wasender. Optionnel : `WASENDER_PERSONAL_ACCESS_TOKEN` pour créer / QR depuis `/admin/whatsapp` (clés alors stockées chiffrées en base).

## Variables d’environnement

Voir `.env.example` (sans valeurs). Obligatoires :

- `DATABASE_URL`
- `AUTH_SECRET` (≥ 32 caractères)
- `OTP_PEPPER` (≥ 32 caractères)
- `WASENDER_PERSONAL_ACCESS_TOKEN` (création / QR de session depuis `/admin/whatsapp`)
- `WASENDER_API_KEY`, `WASENDER_WEBHOOK_SECRET` (optionnels — fallback tant qu’aucune session n’est créée en admin)
- `APP_URL`
- `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`

Pour les tests d’intégration sans Testcontainers : `TEST_DATABASE_URL`.

## Déploiement Coolify

1. Build Nixpacks (`nixpacks.toml`) : `pnpm install` → `prisma generate` → `pnpm build`
2. Pré-déploiement : `pnpm exec prisma migrate deploy`
3. Processus :
   - **web** : `pnpm start`
   - **worker** : `pnpm worker`
4. Healthcheck HTTP : `GET /api/health` (ping DB, réponse `{ "status": "ok" }` sans détail sensible)
5. Secrets uniquement dans Coolify (jamais dans le dépôt)

## Kit Cursor

Les prompts (`prompts/`) et règles (`.cursor/rules/`) guident la construction lot par lot.  
Lots livrés : socle A/B → Lot 1–5 → **Lot 6** (dashboard, stats, campagnes WhatsApp).  
Lot suivant : `prompts/07-durcissement-recette.md`.

### Agent d'impression

Voir [`apps/print-agent/README.md`](apps/print-agent/README.md) — WebSocket `127.0.0.1:9123`, ESC/POS 80 mm.
