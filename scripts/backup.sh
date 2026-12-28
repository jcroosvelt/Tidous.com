#!/usr/bin/env bash
# Sauvegarde chiffrée de la base, à lancer sur un ordinateur de confiance :
#   DATABASE_URL='postgres://…' scripts/backup.sh [dossier]
# Jamais dans GitHub Actions : le dépôt est public et la base contient des données personnelles.
# Il faut pg_dump de la même version que la base ou plus récent (Neon : 17) et gpg.
set -euo pipefail
: "${DATABASE_URL:?adresse directe de la base (hôte sans « -pooler »)}"
dir=${1:-$HOME/sauvegardes-tidous}
umask 077
mkdir -p "$dir"
file="$dir/tidous-$(date -u +%Y%m%d-%H%M%S).dump.gpg"
options=(--symmetric --cipher-algo AES256 --output "$file")
# Sans fichier de phrase secrète, gpg la demande à l'écran.
[ -z "${GPG_PASSPHRASE_FILE:-}" ] || options+=(--batch --pinentry-mode loopback --passphrase-file "$GPG_PASSPHRASE_FILE")
trap 'rm -f "$file"' ERR
pg_dump --format=custom --no-owner --no-privileges "$DATABASE_URL" | gpg "${options[@]}"
echo "Sauvegarde écrite : $file"
