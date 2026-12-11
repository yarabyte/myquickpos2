# Lot 6 — requêtes dashboard (notes EXPLAIN)

Index ajoutés dans `20260309200000_lot6_stats_campaigns` :

- `Payment(method, createdAt)` — CA par moyen
- `Order(waiterId, status)` — ventes par serveuse
- `OrderLine(productId)` — top/flop produits
- `Ticket(createdAt)` — déjà présent (CA temporel)

## Requêtes lourdes (`src/server/services/stats.ts`)

À valider en staging avec :

```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT COALESCE(SUM(t."totalTtc"), 0)
FROM "Ticket" t
WHERE t."createdAt" >= $1 AND t."createdAt" < $2;
```

Attendu : Index Scan / Bitmap Index Scan sur `Ticket_createdAt_idx`, pas de Seq Scan sur volumes réels.

Les agrégats sont mis en cache 5 minutes (`withStatsCache`) — aucun calcul lourd dans le rendu React.
