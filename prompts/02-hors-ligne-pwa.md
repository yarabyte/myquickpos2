# Lot 2 : PWA et mode hors ligne (tablette et caisse)

## Rôle

Expert PWA et systèmes distribués. Applique `.cursor/rules/40-pwa-offline.mdc`. Plan d'abord avec le schéma de la synchronisation.

## Tâches

1. `app/manifest.ts` dynamique (branding), icônes générées depuis le logo (192, 512, maskable), écrans d'installation guidée pour `/salle`, `/caisse`, `/c`.
2. Serwist : `app/sw.ts` avec les stratégies de la règle 40, page `/offline`, exclusions (auth, OTP, paiements), mise à jour différée au verrouillage PIN.
3. `/api/offline/bootstrap` : catalogue, tables, branding, utilisateurs de l'appareil (sans données sensibles), version ETag.
4. Dexie (`src/offline/db.ts`) et outbox (`src/offline/outbox.ts`) : enregistrement des mutations, envoi par lots, réessai exponentiel, déclencheurs `online`/`visibilitychange`/intervalle.
5. `POST /api/sync` : auth appareil, Zod discriminated union par type d'opération, traitement en transaction par opération, idempotence (`SyncOperation.id` unique), réponses `applied|duplicate|rejected`, rate limit.
6. Numérotation provisoire hors ligne et attribution fiscale définitive à la synchro ; réimpression avec le numéro définitif si demandé.
7. Caisse hors ligne : encaissement espèces/CB/références OM-MoMo et impression via l'agent local ; remises hors ligne : PIN manager vérifié localement contre un hash éphémère distribué à l'appareil (expire 24 h), revalidé à la synchro.
8. UI : `OfflineBadge` (en ligne / hors ligne / N en attente / erreur), écran des opérations rejetées avec action.
9. Résolution des conflits : table encaissée ailleurs, produit supprimé, prix modifié (le prix au moment de la commande fait foi s'il date de moins de 24 h, sinon rejet).

## Sécurité

Pas de téléphone complet ni de données d'autres clients dans IndexedDB ; purge à la désactivation de l'appareil ; payload de synchro validé comme toute entrée ; un appareil ne peut synchroniser que ses opérations (deviceId lié au jeton) ; aucune élévation de privilège possible par rejeu.

## Tests

- Unit : outbox (ordre FIFO par entité, idempotence, backoff avec fake timers), résolution de conflits.
- Intégration : rejouer 2 fois le même lot → aucun doublon ; opération d'un autre appareil → rejet ; numérotation définitive sans trou après synchro concurrente de 2 appareils.
- E2E Playwright : `setOffline(true)` → commande + encaissement + ticket provisoire → `setOffline(false)` → un seul ticket définitif en base, audit présent ; mise à jour SW pendant une commande non appliquée avant verrouillage.
- Lighthouse CI : installabilité PWA validée.

## Critères d'acceptation

Un service complet simulé hors ligne puis resynchronisé sans perte ni doublon. Checklist OWASP.
