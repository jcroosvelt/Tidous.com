#!/usr/bin/env bash
# Démarre Tidous sur votre machine : serveur sur le port 3000, site sur http://localhost:5173.
# Il faut Node 22 ou plus, PostgreSQL 16 ou plus déjà lancé, et ffmpeg pour les envois.
set -euo pipefail
cd "$(dirname "$0")/.."

env=services/api/.env
if [ ! -f "$env" ]; then
  sed "s|^JWT_SECRET=\$|JWT_SECRET=$(openssl rand -hex 32)|" services/api/.env.example > "$env"
  chmod 600 "$env"
  echo "Réglages créés dans $env : indiquez DATABASE_URL (une base vide), puis relancez."
  exit 1
fi

(cd services/api && npm ci && npm run build && node --env-file=.env dist/database/migrate.js up)
(cd services/api && exec node --env-file=.env dist/main.js) &
server=$!
trap 'kill "$server" 2>/dev/null || true' EXIT
(cd services/api && node --env-file=.env dist/scripts/seed-dev.js)
cd apps/tidous_web && npm ci && npx vite
