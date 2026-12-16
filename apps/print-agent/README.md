# MyQuickPOS Print Agent

Agent local d'impression ESC/POS 80 mm. **Écoute uniquement sur 127.0.0.1**.

## Démarrage

```bash
cd apps/print-agent
pnpm install
PRINT_AGENT_TOKEN=<jeton-appareil> PRINTER_HOST=192.168.1.50 pnpm dev
```

Le jeton peut être celui de l'appairage POS (stocké en IndexedDB à l'appairage) ou un jeton dédié généré en admin (« Générer un jeton impression ») : même valeur dans `PRINT_AGENT_TOKEN` et collée sur la caisse (badge imprimante).

Variables :

- `PRINT_AGENT_PORT` (défaut 9123)
- `PRINT_AGENT_TOKEN` — jeton d'appareil (obligatoire en prod)
- `PRINTER_TRANSPORT` — `tcp` (défaut) ou `usb`
- `PRINTER_HOST` / `PRINTER_PORT` (TCP 9100) si `tcp`
- `PRINTER_DEVICE` (défaut `/dev/usb/lp0`) si `usb`

## Relais tablettes (Wi-Fi du restaurant)

Le WebSocket d’impression reste sur `127.0.0.1`. Un second serveur HTTP écoute sur le port `9130` (adresse du PC) pour que les tablettes envoient les commandes quand Internet tombe. La caisse parle à `http://127.0.0.1:9130`.

Deux jetons distincts, générés en admin (« Générer les jetons du relais »), affichés une seule fois :

- `LAN_HUB_CASHIER_TOKEN` — instantané, liste, encaissement espèces, impression. Refusé s’il n’arrive pas de localhost.
- `LAN_HUB_TABLET_TOKEN` — créer et envoyer une commande. Pas d’encaissement, pas de lecture des empreintes PIN.

Autres variables : `LAN_HUB_PORT` (défaut 9130), `LAN_HUB_HOST` (défaut `0.0.0.0`), `LAN_HUB_DB` (fichier SQLite local).

Les prix sont recalculés depuis le catalogue poussé par la caisse. Le ticket imprimé porte un numéro provisoire ; le numéro fiscal est attribué au moment de la synchro.

### USB (Linux)

```bash
PRINTER_TRANSPORT=usb PRINTER_DEVICE=/dev/usb/lp0 PRINT_AGENT_TOKEN=... pnpm start
```

Ajouter l'utilisateur au groupe `lp` si besoin : `sudo usermod -aG lp $USER`.

### USB (Windows)

Préférer un partage TCP (Raw 9100) via le pilote ou un utilitaire type « TCP/IP printer ». Sinon exposer le port COM/USB comme fichier et pointer `PRINTER_DEVICE` (ex. chemin fourni par un redirecteur). La voie recommandée reste `PRINTER_TRANSPORT=tcp`.

## Service systemd (Linux)

```ini
[Unit]
Description=MyQuickPOS Print Agent
After=network.target

[Service]
Type=simple
WorkingDirectory=/opt/myquickpos/print-agent
Environment=PRINT_AGENT_TOKEN=...
Environment=PRINTER_TRANSPORT=tcp
Environment=PRINTER_HOST=192.168.1.50
ExecStart=/usr/bin/node dist/index.js
Restart=always

[Install]
WantedBy=multi-user.target
```

## Service Windows

Utiliser `nssm` ou un service Node :

```
nssm install MyQuickPOSPrint "C:\Program Files\nodejs\node.exe" "C:\myquickpos\print-agent\dist\index.js"
```

## Protocole WebSocket

1. `{"type":"auth","token":"..."}`
2. `{"type":"print","ticket":{...},"openDrawer":true}` — ticket fiscal / duplicata / bons
3. `{"type":"print","reportZ":{...}}` — rapport Z
4. `{"type":"drawer"}`

Si l'imprimante est indisponible, les jobs restent en file mémoire locale.
