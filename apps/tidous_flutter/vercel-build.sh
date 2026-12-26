#!/usr/bin/env bash
# Construit la version Web sur Vercel, qui ne fournit pas Flutter.
set -euo pipefail
: "${API_URL:?API_URL manquant : adresse publique du site}"
: "${REALTIME_URL:?REALTIME_URL manquant : adresse publique du serveur}"
git clone --depth 1 --branch 3.50.4 https://github.com/flutter/flutter.git "$HOME/flutter"
export PATH="$HOME/flutter/bin:$PATH"
flutter config --no-analytics
flutter pub get
flutter build web --release --no-web-resources-cdn --dart-define=API_URL="$API_URL" --dart-define=REALTIME_URL="$REALTIME_URL"
