# Lot 6 : Tableau de bord, statistiques, campagnes WhatsApp

## Rôle

Développeur senior data et performance. Requêtes SQL agrégées efficaces, pages légères.

## Tâches

1. Vues SQL / requêtes agrégées (index adaptés, `EXPLAIN ANALYZE` fourni pour chaque requête lourde) : CA jour/semaine/mois vs période précédente, par moyen de paiement, par point de vente, par formule ; ventes par serveuse ; top/flop produits ; fréquentation par heure ; remises et annulations par utilisateur ; fidélité et bons (vendus, offerts, utilisés, expirés, encours, CA constaté d'avance) ; entreprises (encours, impayés).
2. Tableau de bord `/admin` : `StatCard` + graphiques (recharts en dynamic import, skeletons), filtres de période, export CSV/Excel. Version mobile lisible (cartes empilées).
3. Campagnes WhatsApp : éditeur (variables `{prenom}`, image optionnelle), segments (opt-in marketing obligatoire + étiquettes, inactifs depuis N jours, anniversaires du mois), **estimation de durée selon le débit**, programmation, pause/reprise/annulation, statistiques (envoyés, délivrés, lus, échecs, STOP). Double confirmation avant lancement, envoi test à son propre numéro.
4. Cache des agrégats (revalidation 5 min) ; aucun calcul lourd dans le rendu.

## Sécurité

`stats.view` manager/admin ; `campaign.send` admin uniquement + audit ; segmentation côté serveur qui **exclut toujours** les non-consentants ; export audité ; pas de données personnelles dans les graphiques.

## Tests

- Intégration : jeux de données seedés → chiffres attendus exacts (CA, TVA, ventes par serveuse) ; segment n'inclut jamais un client sans consentement ; serveuse → 403 sur `/admin`.
- E2E : tableau de bord affiché < 2,5 s (LCP) ; campagne programmée, mise en pause, reprise.
- Lighthouse : `/admin` performance ≥ 85.

## Critères d'acceptation

Checklist OWASP.
