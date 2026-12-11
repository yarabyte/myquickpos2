# MyQuickPOS : design system responsive et PWA

Objectif : **léger, joli, ergonomique**. Une interface sobre aux couleurs du restaurant client, rapide sur un téléphone d'entrée de gamme en 3G/4G, et utilisable d'une main en plein service.

## 1. Fondations

### Couleurs

L'admin choisit 3 couleurs. Tout le reste est neutre.

| Token                                          | Rôle                                                           | Exemple par défaut          |
| ---------------------------------------------- | -------------------------------------------------------------- | --------------------------- |
| `--primary`                                    | Actions principales, bouton Envoyer/Encaisser, éléments actifs | `#E4572E` (orange cuivré)   |
| `--secondary`                                  | Fonds de sections, onglets inactifs, chips                     | `#1F2A44` (bleu nuit)       |
| `--accent`                                     | Badges fidélité, mises en avant, focus                         | `#F3B61F` (or)              |
| neutres `zinc`                                 | Fonds, textes, bordures                                        | `zinc-50` à `zinc-950`      |
| `success` / `warning` / `destructive` / `info` | États fixes                                                    | vert / ambre / rouge / bleu |

Génération côté serveur (layout racine) :

```tsx
// src/app/layout.tsx (extrait)
const t = await getBrandTokens(); // hex -> oklch + foreground calculé (contraste AA)
<style
  nonce={nonce}
>{`:root{--primary:${t.primary};--primary-foreground:${t.primaryFg};
--secondary:${t.secondary};--secondary-foreground:${t.secondaryFg};
--accent:${t.accent};--accent-foreground:${t.accentFg};--ring:${t.primary};}
.dark{--primary:${t.primaryDark};}`}</style>;
```

Garde-fous : si une couleur ne permet pas un contraste AA avec blanc ni noir, l'admin voit un avertissement et une teinte corrigée est proposée.

### Typographie

- Pile système ou Inter variable auto-hébergée (`next/font/local`, ~30 Ko).
- Tailles de base : admin 14 px, client 16 px, tablette et caisse 18 px.
- Montants : `font-semibold tabular-nums`, total en 32–48 px.

### Espacement, formes, mouvement

- Grille de 4 px, rayon `0.75rem`, ombres `shadow-sm` seulement.
- Animations ≤ 150 ms (`transition-colors`, `transform`), désactivées si `prefers-reduced-motion`.

### Breakpoints

| Écran             | Largeur cible    | Mise en page                                                         |
| ----------------- | ---------------- | -------------------------------------------------------------------- |
| Téléphone client  | 360–430 px       | Une colonne, navigation en bas                                       |
| Tablette serveuse | 800–1280 px      | Portrait : produits + feuille commande en bas ; paysage : 2 colonnes |
| Caisse            | 1280–1920 px     | 3 colonnes                                                           |
| Admin             | 360 px → desktop | Sidebar repliable, tableaux → cartes sur mobile                      |

## 2. Composants clés (shadcn + maison)

`PinPad`, `TableGrid`, `ProductTile`, `OrderTicket`, `PaymentPad`, `MoneyDisplay`, `QrScanner`, `ManagerApprovalDialog`, `OfflineBadge`, `StatCard`, `EmptyState`, `LoyaltyCard`, `VoucherCard`.
Chaque écran prévoit 4 états : chargement (skeleton), vide, erreur, hors ligne.

## 3. Écrans

### 3.1 Tablette serveuse `/salle` (paysage)

```
┌──────────────────────────────────────────────────────────────────┐
│ [Logo] Table 5 · 4 couverts   Client: Marie N. ★ 4/5   ● En ligne │
├───────────────────────────────────────────┬──────────────────────┤
│ [Buffets][Plats][Boissons][Cocktails][🔍]  │ Commande T5          │
│ ┌─────────┐┌─────────┐┌─────────┐┌───────┐ │ 2× Buffet soir 12000 │
│ │ Buffet  ││ Buffet  ││ Buffet  ││ Poulet│ │ 1× Coca      1000    │
│ │ midi    ││ soir    ││ enfant  ││ DG    │ │   + glaçons          │
│ │ 5 000   ││ 6 000   ││ 3 000   ││ 4 500 │ │ 1× Jus       1500    │
│ └─────────┘└─────────┘└─────────┘└───────┘ │                      │
│ ┌─────────┐┌─────────┐┌─────────┐┌───────┐ │──────────────────────│
│ │ …       ││         ││         ││       │ │ Total     14 500 XAF │
│ └─────────┘└─────────┘└─────────┘└───────┘ │ [ Envoyer à la caisse ]│
│                                            │ [Addition] [Transférer]│
└───────────────────────────────────────────┴──────────────────────┘
```

- Tuiles 140×110 px min, couleur de catégorie en liseré, prix en gros.
- Portrait : le panneau commande devient une feuille en bas (Sheet) avec résumé « 4 articles · 14 500 » toujours visible.
- Écran PIN : logo, pavé 3×4 de touches 72 px, nom de la serveuse après validation.
- Plan de salle : grille de cartes de table (libre = neutre, occupée = primary, addition demandée = accent qui pulse).

### 3.2 Caisse `/caisse`

```
┌──────────────┬──────────────────────────────┬───────────────────────┐
│ Tables (8)   │ Table 5 · Aïcha · 4 couv.     │  Reste à payer        │
│ ● T5  14 500 │ 2× Buffet soir       12 000   │      14 500 XAF       │
│ ◐ T2   8 000 │ 1× Coca               1 000   │ [1000][2000][5000]    │
│ ○ Comptoir   │ 1× Jus                1 500   │ [10000][Exact]        │
│ Comptes bar  │ Remise (manager)         -0   │ [Espèces F1][OM F2]   │
│ Entreprises  │ HT 12 159  TVA 2 341          │ [MoMo F3][CB F4]      │
│              │ [Partager] [Remise] [Client]  │ [Bon/QR F5][Compte]   │
│              │                              │ Rendu :  5 500 XAF    │
│              │                              │ [  ENCAISSER  ]       │
└──────────────┴──────────────────────────────┴───────────────────────┘
```

- Rendu de monnaie en 40 px, `aria-live`.
- Toutes les actions au clavier, focus visible.

### 3.3 Espace client mobile `/c`

```
┌─────────────────────┐
│ [Logo]  Bonjour Marie│
│ ┌─────────────────┐ │
│ │   ▓▓ QR CODE ▓▓  │ │
│ │    MQ-00123      │ │
│ └─────────────────┘ │
│ Fidélité  ●●●●○      │
│ Encore 1 buffet et  │
│ le suivant est offert│
│ Mes bons (2)      >  │
│ ┌ Buffet soir ─────┐ │
│ │ exp. 12/03 [Offrir]│
│ └──────────────────┘ │
├─────────────────────┤
│ 🏠 Carte  🎟 Bons  👤 │
└─────────────────────┘
```

- Inscription : 3 écrans (téléphone, code, profil) avec barre de progression.
- Bouton « Ajouter à l'écran d'accueil » guidé (Android natif, iOS instructions).

### 3.4 Admin

- Sidebar (Tableau de bord, Ventes, Catalogue, Salle, Clients, Fidélité & bons, Entreprises, WhatsApp, Paramètres, Audit), repliable en icônes ; sur mobile, menu en Sheet.
- Tableau de bord : 4 `StatCard` (CA du jour, couverts, panier moyen, impayés), graphique CA 30 jours, top produits, ventes par serveuse.
- Tableaux shadcn (`DataTable`) qui deviennent des cartes sous 640 px.

## 4. PWA

- 3 points d'entrée installables (`/salle`, `/caisse`, `/c`), manifest dynamique aux couleurs du client.
- Shell en cache : ouverture instantanée après la première visite.
- `OfflineBadge` permanent sur tablette et caisse : vert (en ligne), ambre (hors ligne · 3 en attente), rouge (erreur de synchro, toucher pour voir).
- Mise à jour appliquée au verrouillage PIN, jamais pendant une commande.

## 5. Budget de légèreté

| Page                | JS initial (gzip) | LCP 4G                                 |
| ------------------- | ----------------- | -------------------------------------- |
| `/c` client         | < 100 Ko          | < 2,0 s                                |
| `/salle`, `/caisse` | < 150 Ko          | < 2,5 s (instantané ensuite via cache) |
| `/admin`            | < 180 Ko          | < 2,5 s                                |
