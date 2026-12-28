#!/usr/bin/env bash
# Restaure une sauvegarde de backup.sh dans une base VIDE :
#   TARGET_DATABASE_URL='postgres://…' scripts/restore.sh fichier.dump.gpg
# Une base qui contient déjà des tables est refusée : rien n'y est effacé.
set -euo pipefail
: "${TARGET_DATABASE_URL:?adresse de la base vide à remplir}"
file=${1:?fichier de sauvegarde}
tables=$(psql "$TARGET_DATABASE_URL" -tAc "SELECT count(*) FROM pg_tables WHERE schemaname NOT IN ('pg_catalog','information_schema')")
if [ "$tables" != 0 ]; then
  echo "La base de destination n'est pas vide ($tables tables) : rien n'a été fait." >&2
  exit 1
fi
options=(--decrypt)
[ -z "${GPG_PASSPHRASE_FILE:-}" ] || options+=(--batch --pinentry-mode loopback --passphrase-file "$GPG_PASSPHRASE_FILE")
gpg "${options[@]}" "$file" | pg_restore --no-owner --no-privileges --exit-on-error --single-transaction --dbname "$TARGET_DATABASE_URL"
echo "Sauvegarde restaurée."
