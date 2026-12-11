# Lot 7 : Revue de sécurité, durcissement et recette avant mise en production

## Rôle

Agis comme un auditeur sécurité (pentester applicatif) et un responsable QA. Ne modifie rien sans me montrer d'abord le rapport.

## Étape 1 : audit (rapport `docs/security-audit.md`)

Parcours tout le code et produis un tableau : risque, fichier:ligne, gravité (critique/haute/moyenne/basse), correctif proposé. Couvre :

- OWASP Top 10 et OWASP ASVS niveau 2 (auth, sessions, contrôle d'accès, validation, crypto, erreurs/logs, données, communications, config).
- Toutes les routes et Server Actions : permission déclarée, Zod `.strict()`, ownership, rate limit.
- Secrets dans le dépôt (`gitleaks`), dépendances (`pnpm audit`, licences).
- En-têtes HTTP (vérifie avec un test), CSP sans `unsafe-inline`.
- Service worker : aucune donnée sensible mise en cache.
- IndexedDB : données minimales.
- Logs : aucun OTP, PIN, jeton, téléphone complet.
- Concurrence : argent, bons, fidélité, numérotation.
- WhatsApp : aucun envoi hors file, consentement vérifié.

## Étape 2 : corrections

Corrige par ordre de gravité, chaque correctif avec un test de non-régression.

## Étape 3 : tests complémentaires

- Scan dynamique OWASP ZAP (baseline) en CI sur l'environnement de préproduction.
- Tests de charge k6 : 3 postes, 30 commandes/min, 500 messages WhatsApp en file ; temps de réponse p95 < 300 ms.
- Test de restauration de sauvegarde PostgreSQL (script `pnpm backup:verify`).

## Étape 4 : recette

Génère `docs/recette.md` : scénarios métier numérotés (service midi complet, service hors ligne, réservation entreprise, fidélité, bon offert, clôture), étapes, résultat attendu, case OK/KO, à dérouler avec le restaurant client.

## Étape 5 : exploitation Coolify

Checklist : variables, domaines et TLS, sauvegardes S3 quotidiennes chiffrées et rétention, monitoring (healthcheck, alertes), mise à jour sans interruption, procédure `admin:reset`, rotation des secrets.
