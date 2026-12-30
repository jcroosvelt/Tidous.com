#!/usr/bin/env bash
# Met sur GitHub la version de l'application déposée en administration, et retire les anciennes.
# Lancé par .github/workflows/publier-app.yml (GH_TOKEN fourni par GitHub, GH_REPO = ce dépôt).
set -euo pipefail
API=${API:-https://tidous-api.vercel.app}
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
get() { curl -fsS --max-time 120 --retry 3 --retry-delay 10 --retry-all-errors "$@"; }

# Une réponse illisible arrête tout ici : rien n'est supprimé sur un serveur en panne.
get "$API/v1/app/pending" -o "$work/pending.json"
jq -e 'has("release")' "$work/pending.json" >/dev/null

if jq -e '.release != null' "$work/pending.json" >/dev/null; then
  id=$(jq -er '.release.id' "$work/pending.json")
  code=$(jq -er '.release.versionCode | numbers' "$work/pending.json")
  file=$(jq -er '.release.file | select(test("^Tidous-[A-Za-z0-9.-]+[.]apk$"))' "$work/pending.json")
  : > "$work/$file"
  for path in $(jq -er '.release.parts[] | select(test("^/v1/app/pending/[0-9a-f-]+/parts/[0-9]+$"))' "$work/pending.json"); do
    get "$API$path" >> "$work/$file"
  done
  echo "$(jq -er '.release.sha256' "$work/pending.json")  $work/$file" | sha256sum -c -
  jq -r '.release.notes' "$work/pending.json" > "$work/notes"
  gh release delete "app-v$code" --cleanup-tag --yes 2>/dev/null || true # reste d'un essai interrompu
  gh release create "app-v$code" "$work/$file" --title "Tidous $(jq -r '.release.versionName' "$work/pending.json")" --notes-file "$work/notes" --latest
  get -X POST "$API/v1/app/pending/$id/done"
fi

# Seule la version proposée par le serveur reste sur GitHub.
get "$API/v1/app/release" -o "$work/current.json"
jq -e 'has("release")' "$work/current.json" >/dev/null
keep=$(jq -r 'if .release then "app-v\(.release.versionCode)" else "" end' "$work/current.json")
gh release list --limit 100 --json tagName --jq '.[].tagName' > "$work/tags"
while read -r tag; do
  if [[ $tag =~ ^app-v[0-9]+$ && $tag != "$keep" ]]; then gh release delete "$tag" --cleanup-tag --yes; fi
done < "$work/tags"
