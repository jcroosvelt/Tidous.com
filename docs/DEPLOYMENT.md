# Déploiement

Rien n'est déployé.

## Démarrage local

```sh
cd services/api && cp .env.example .env    # renseigner DATABASE_URL et JWT_SECRET
npm ci && npm run build
node --env-file=.env dist/database/migrate.js up
node --env-file=.env dist/main.js          # documentation : http://localhost:3000/docs

cd apps/tidous_flutter
flutter run -d chrome --web-port 8080
```

Tests de l'API : `TEST_DATABASE_URL=postgres://… npm test` (la base indiquée est **vidée**).

## APK et signature

1. Compiler (sur demande seulement), APK universel : `flutter build apk --release --dart-define=API_URL=https://…`
2. Déposer l'APK dans `releases/` et pousser : le workflow « Signer les APK » le re-signe.
3. Secrets GitHub à créer une fois : `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`.

Création de la clé, sur votre ordinateur : `keytool -genkeypair -v -keystore tidous.keystore -alias tidous -keyalg RSA -keysize 4096 -validity 10000`, puis `base64 -w0 tidous.keystore`. Conservez-la en lieu sûr : sans elle, aucune mise à jour de l'application n'est possible. Ne la mettez jamais dans Git.

| Environnement | Base | Services externes |
|---|---|---|
| local | PostgreSQL 16 et Redis locaux | bacs à sable, ffmpeg |
| staging | branche Neon dédiée | comptes de test |
| production | branche Neon principale protégée | comptes réels |

Secrets : variables d'environnement côté serveur, jamais dans Git. `.env.example` et la commande de démarrage unique arriveront avec l'API (Phase 1). Hébergeur de l'API : à choisir après D2 et D3, de préférence près de la région Neon.

## Ouvrir les liens partagés dans l'application Android (BLOCKED : domaine et clé de signature)

1. Acheter `tidous.com` (ou changer `linkHost` dans `android/app/build.gradle.kts`), héberger le Web et construire avec `--dart-define=PUBLIC_URL=https://tidous.com`.
2. Publier `https://tidous.com/.well-known/assetlinks.json` avec l'empreinte SHA-256 de la clé de signature de l'APK (`keytool -list -v -keystore <clé>`) :

```json
[{"relation": ["delegate_permission/common.handle_all_urls"], "target": {"namespace": "android_app", "package_name": "com.tidous.app", "sha256_cert_fingerprints": ["<EMPREINTE>"]}}]
```

Sans cette vérification, Android ouvre le lien dans le navigateur.

## Temps réel

- L'hébergeur de l'API doit accepter les connexions WebSocket longues (un hébergement sans serveur ne convient pas).
- `REALTIME_DATABASE_URL` : connexion directe à Neon (hôte sans `-pooler`), car `LISTEN` ne fonctionne pas à travers un répartiteur.
