#!/bin/sh
# Next.js (Traefik) + worker WhatsApp dans le même conteneur Coolify.
set -eu

pnpm worker &

exec env HOSTNAME=0.0.0.0 PORT="${PORT:-3000}" node .next/standalone/server.js
