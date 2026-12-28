#!/usr/bin/env bash
# Construit le site Web (apps/tidous_web). Le projet Vercel garde ce dossier-ci comme racine.
# L'application Android se compile ailleurs, avec Flutter.
set -euo pipefail
# Le temps réel (WebSocket) va directement au serveur : la réécriture « /v1 » du site ne le relaie pas.
# L'adresse du serveur est celle de cette réécriture, dans vercel.json.
api=$(node -p "new URL(require('./vercel.json').rewrites[0].destination).origin")
cd ../tidous_web
npm ci --include=dev
VITE_REALTIME_URL="$api" npm run build
rm -rf ../tidous_flutter/build/web
mkdir -p ../tidous_flutter/build
cp -r dist ../tidous_flutter/build/web
