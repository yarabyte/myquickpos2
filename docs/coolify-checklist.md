# Checklist exploitation Coolify

## Variables (secrets — jamais dans le dépôt)

- [ ] `DATABASE_URL` (Postgres managé / volume)
- [ ] `AUTH_SECRET` (≥ 32 octets, rotation documentée)
- [ ] `OTP_PEPPER` (≥ 32 octets)
- [ ] `APP_URL` (HTTPS public)
- [ ] `WASENDER_API_KEY` + `WASENDER_WEBHOOK_SECRET` (session déjà créée) **ou**
- [ ] `WASENDER_PERSONAL_ACCESS_TOKEN` (PAT — création / QR depuis `/admin/whatsapp`)
- [ ] `WASENDER_API_KEY` / `WASENDER_WEBHOOK_SECRET` (optionnels si session créée dans `/admin/whatsapp`)
- [ ] `S3_*` (sauvegardes / logos)
- [ ] `NODE_ENV=production`

## Domaine et TLS

- [ ] Domaine custom + certificat Let’s Encrypt Coolify
- [ ] Redirection HTTP → HTTPS
- [ ] Healthcheck `GET /api/health`

## Processus

- [ ] App Next.js (Nixpacks / `pnpm build` + `pnpm start`)
- [ ] Worker séparé : `pnpm worker` (pg-boss / WhatsApp)
- [ ] Une instance = un restaurant (pas de multi-tenant partagé)

## Sauvegardes

- [ ] Dump PostgreSQL quotidien chiffré → S3
- [ ] Rétention ≥ 14 j (idéal 30 j)
- [ ] Test de restauration : `pnpm backup:verify` sur un dump de préprod

## Monitoring / alertes

- [ ] Healthcheck Coolify + alerte down
- [ ] Disque / RAM
- [ ] File WhatsApp en pause (dashboard admin)

## Mises à jour

- [ ] Déploiement rolling ou blue/green si possible
- [ ] `prisma migrate deploy` avant démarrage app
- [ ] Smoke post-deploy : login PIN + health

## Procédures

- [ ] `pnpm admin:reset` (codes de secours) — hors bande, journalisé
- [ ] Rotation `AUTH_SECRET` / `OTP_PEPPER` (sessions invalidées)
- [ ] Révocation appareil compromis (admin devices)
