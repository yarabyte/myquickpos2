#!/bin/sh
# Next.js (Traefik) + worker WhatsApp dans le même conteneur Coolify.
set -eu

if [ -x "./node_modules/.bin/prisma" ]; then
  ./node_modules/.bin/prisma migrate deploy
else
  echo "prisma introuvable : impossible d'appliquer les migrations" >&2
  exit 1
fi

pnpm worker &

exec env HOSTNAME=0.0.0.0 PORT="${PORT:-3000}" node .next/standalone/server.js
