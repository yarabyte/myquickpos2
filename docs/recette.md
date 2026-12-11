# Recette MyQuickPOS — avant mise en production

À dérouler avec le restaurant client. Cocher OK/KO ; noter les écarts.

| #   | Scénario                        | Étapes                                                                                                                                                            | Résultat attendu                                                                             | OK/KO |
| --- | ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ----- |
| 1   | **Installation / admin**        | Ouvrir `/setup` → OTP WhatsApp admin → branding (nom, 3 couleurs, logo) → créer manager + caissier + serveuse → appairer tablette + caisse                        | Branding visible ; appareils actifs ; utilisateurs liés                                      | ☐     |
| 2   | **Service midi complet**        | Ouvrir caisse (fond de caisse) → ouvrir table 4 couverts → ajouter 4 buffets + boissons → envoyer → demander l’addition → encaisser espèces + OM → ticket ESC/POS | Ticket fiscal numéroté ; caisse à jour ; table libre                                         | ☐     |
| 3   | **Remise / annulation manager** | Remise % > seuil → PIN manager → OK ; annuler une ligne → PIN manager                                                                                             | Remise et void audités ; refus si mauvais PIN                                                | ☐     |
| 4   | **Service hors ligne**          | Couper le réseau sur tablette → ouvrir commande + lignes → reconnecter → sync                                                                                     | Commande présente côté serveur ; void/remise refusés sans PIN vault ; aucun PIN en IndexedDB | ☐     |
| 5   | **Bar au comptoir**             | Mode BAR → articles → encaissement immédiat CB/MoMo                                                                                                               | Ticket OK ; session caisse cohérente                                                         | ☐     |
| 6   | **Réservation entreprise**      | Créer entreprise + contact → devis → envoi WhatsApp → acceptation → acompte → service → facture solde                                                             | Solde et vieillissement OK ; PDF téléchargeable                                              | ☐     |
| 7   | **Fidélité**                    | Client OTP WhatsApp → X buffets → Y offerts                                                                                                                       | Compteur + bon récompense ; STOP marketing respecté                                          | ☐     |
| 8   | **Bon prépayé offert**          | Vente bons → offre WhatsApp → acceptation → utilisation à table                                                                                                   | Une seule utilisation ; transfert anti double-emploi                                         | ☐     |
| 9   | **Campagne WhatsApp**           | Segment consentement marketing → estimation → test → envoi                                                                                                        | File débitée ; hors plage / sans consentement = annulé                                       | ☐     |
| 10  | **Clôture**                     | Rapport X → clôture Z → écarts de caisse                                                                                                                          | Session fermée ; Z figé ; réouverture = élévation manager                                    | ☐     |
| 11  | **Sécurité smoke**              | Accès `/admin` sans session ; sync void PIN faux ; webhook Wasender signature invalide                                                                            | 401/403/429 selon cas ; audit écrit                                                          | ☐     |

**Signataires**

| Rôle        | Nom | Date | Visa |
| ----------- | --- | ---- | ---- |
| Restaurant  |     |      |      |
| Intégrateur |     |      |      |
