# Déploiement

Site et serveur en ligne sur Vercel, pour des essais. Avant l'ouverture au public : [PRODUCTION.md](PRODUCTION.md).

## Démarrage local

Avec Node 22, PostgreSQL déjà lancé et ffmpeg : `scripts/dev.sh`. Au premier lancement il crée `services/api/.env` et demande l'adresse d'une base vide ; ensuite il démarre le serveur, le site (http://localhost:5173) et, à sa création, affiche le mot de passe d'un compte d'essai (développement seulement).

À la main :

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

Secrets : variables d'environnement côté serveur, jamais dans Git. Les réglages sont décrits dans `services/api/.env.example`.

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

## Vercel

État : deux projets en ligne ; `main` se publie seul.

À savoir avant la mise en ligne :
- Le plan Hobby est réservé à un usage non commercial : Tidous vend des abonnements et demande le plan Pro.
- Faire confirmer par écrit au support Vercel qu'un service de contenu pour adultes avec vérification d'âge est accepté (règles d'utilisation à lire avant).
- Sans les réglages Bunny (voir « Bunny » plus bas), l'envoi de vidéos et de photos répond « pas encore activé » (et une requête vers l'API est limitée à 4,5 Mo).

Deux projets, importés du même dépôt GitHub :

| Projet | Root Directory | Variables |
|---|---|---|
| `tidous-api` | `services/api` | `APP_ENV=staging`, `TIDOUS_DATABASE_URL` (connexion à la base Neon de Tidous ; prioritaire sur `DATABASE_URL`, le temps réel en déduit l'adresse sans `-pooler`), `JWT_SECRET`, `CRON_SECRET` (32 caractères aléatoires chacun), `TRUSTED_PROXY_HOPS=1`, `WEB_ORIGINS` (adresse du site) |
| `tidous-web` | `apps/tidous_flutter` | aucune |

Depuis le 28/12/2026, `tidous-web` publie le site `apps/tidous_web` (sans Flutter). Son dossier racine reste `apps/tidous_flutter` : `vercel.json` et `vercel-build.sh` y construisent le nouveau site, ce qui demande l'option « Include source files outside of the Root Directory ». Les variables `API_URL` et `REALTIME_URL` ne servent plus : l'adresse du serveur est celle de la réécriture `/v1` de `vercel.json`, aussi utilisée pour le temps réel (qu'une réécriture Vercel ne relaie pas). Revenir à l'ancien site : « Instant Rollback » dans Vercel, ou annuler le commit de la bascule. Le dossier `apps/tidous_flutter` garde les pages simples, les traductions et les images que le site reprend.

Les secrets se saisissent dans Vercel, jamais dans le dépôt ni dans une discussion.

Reste à faire :
1. Vérifier en ligne les messages en direct entre deux comptes, la détection du pays (gourdes en Haïti) et la tâche quotidienne.
2. La tâche programmée tourne une fois par jour ; avec le plan Pro, la passer à toutes les 10 minutes. Les appels à durée dépassée sont aussi fermés quand un appareil interroge l'API.
3. La limite de débit générale est tenue en mémoire, donc par instance : à compléter par le pare-feu Vercel.

### Vérifier après un déploiement

- `/health` du serveur répond `{"status":"ok"}`. Sinon le champ `detail` nomme la cause (variable manquante, mauvaise base).
- Le serveur refuse de démarrer sur une base qui ne contient pas les tables de Tidous.
- Vérifié en ligne le 27/12/2026 : inscription, connexion, profil, renouvellement de session, listes, déconnexion, origine du site, refus d'un jeton faux en temps réel. Non vérifié : messages en direct entre deux comptes, détection d'Haïti, tâche quotidienne.

## Bunny : vidéo et stockage (code prêt, NON ACTIF)

Le code est écrit et essayé contre un faux Bunny sur une machine de développement. **Il n'a jamais été essayé avec un vrai compte Bunny** : ne rien annoncer comme actif avant la liste de contrôle ci-dessous.

Avant de payer : faire confirmer par écrit au support Bunny que le contenu pour adultes avec vérification d'âge est accepté.

### Dans le tableau de bord Bunny

1. Stream : créer une bibliothèque vidéo.
   - Activer l'authentification par jeton du CDN (« Token authentication »), pour que les liens expirent.
   - Filigrane : `services/api/assets/watermark.png`, en haut à droite (il est alors incrusté dans toutes les vidéos).
   - Activer le « MP4 fallback » : sans lui, le téléchargement d'une vidéo répond « pas disponible ».
   - Webhook : `https://tidous-api.vercel.app/v1/webhooks/bunny`.
   - Ne pas activer le blocage des accès directs sans référent : le lecteur Android n'en envoie pas.
2. Sur la zone de diffusion de la bibliothèque, autoriser les requêtes d'un autre domaine (CORS) pour les fichiers `mp4` et `m3u8` (nécessaire au téléchargement et à la lecture sur le site).
3. Storage : créer une zone de fichiers **sans zone de diffusion publique** (elle contient les photos, les messages vocaux et les pièces d'identité).

### Variables du projet `tidous-api` (dans Vercel, jamais dans le dépôt ni dans une discussion)

| Variable | Où la trouver chez Bunny |
|---|---|
| `BUNNY_STREAM_LIBRARY_ID` | Bibliothèque, onglet API |
| `BUNNY_STREAM_API_KEY` | Bibliothèque, onglet API |
| `BUNNY_STREAM_CDN_HOSTNAME` | Bibliothèque, onglet API (`vz-….b-cdn.net`) |
| `BUNNY_STREAM_TOKEN_KEY` | Sécurité de la bibliothèque, clé du jeton |
| `BUNNY_STORAGE_ZONE` | Nom de la zone de fichiers |
| `BUNNY_STORAGE_PASSWORD` | Zone de fichiers, « FTP & API Access » |
| `BUNNY_STORAGE_HOSTNAME` | Facultatif : seulement si la zone n'est pas dans la région par défaut (`ny.storage.bunnycdn.com`, etc.) |

Les quatre variables `BUNNY_STREAM_*` vont ensemble : s'il en manque une, la vidéo reste éteinte et le journal du serveur nomme celles qui manquent. Publier de nouveau le projet après la saisie.

### Contrôle avec le vrai compte

1. Publier une vidéo depuis le site puis depuis l'application ; elle passe en ligne après le traitement.
2. La lire sur le site et sur un téléphone ; vérifier le logo, et le pseudo au milieu à droite.
3. Publier une photo (logo et pseudo incrustés) et une story de plus de 2 minutes (refusée).
4. Ouvrir un lien de vidéo sans son jeton : il doit être refusé.
5. Télécharger avec un compte abonné à Tidous.
6. Envoyer une pièce d'identité et la voir en administration.

À savoir : le pseudo des vidéos est affiché par le lecteur, il n'est pas dans le fichier téléchargé (le filigrane Bunny est le même pour toute la bibliothèque). Les photos et les messages vocaux passent par le serveur, limité à 4 Mo par fichier ; le site et l'application réduisent les photos avant l'envoi.

## Pages simples, en-têtes et Google (27/12/2026)

`vercel.json` du site donne des adresses sans `.html` (`/confidentialite`), les en-têtes de sécurité, un jour de cache aux images et un an aux fichiers dont le nom change à chaque construction. `404.html`, `robots.txt` et `sitemap.xml` sont dans `apps/tidous_flutter/web/`. À l'achat du domaine : remplacer `tidous-web.vercel.app` dans `apps/tidous_web/index.html`, `web/sitemap.xml`, `web/robots.txt` et `tool/privacy_page.dart`, puis ajouter le site à Google Search Console (compte Google du propriétaire).

Vercel limite le nombre de constructions par jour sur l'offre gratuite. Les branches `claude/*` ne sont donc pas publiées ; seule `main` l'est. Après un refus « build rate limit », relancer la publication de `main` une fois le délai passé.

## Adresses des créateurs (après l'achat de tidous.com)

1. Ajouter `tidous.com` et `*.tidous.com` au projet `tidous-web` sur Vercel. Le domaine générique demande de confier le DNS du domaine à Vercel (serveurs de noms).
2. Dans `tidous-api` : `CREATOR_DOMAIN=tidous.com`, et ajouter `https://tidous.com` à `WEB_ORIGINS`.
3. Changer les adresses écrites dans `apps/tidous_web/index.html`, `robots.txt` et `sitemap.xml`.
4. Sur Vercel, faire rediriger `www.tidous.com` vers `tidous.com`. Ne confier aucun sous-domaine de tidous.com à un autre hébergeur : les cookies de connexion y seraient envoyés.
5. Essayer « pseudo.tidous.com » avant de l'annoncer : connexion faite sur tidous.com, messagerie, déconnexion.

Domaine personnel d'un créateur : après sa preuve DNS, l'ajouter au projet `tidous-web`, lui donner l'enregistrement demandé par Vercel (A ou CNAME), puis « Activer » dans l'administration. Le site renvoie alors ce domaine vers l'espace du créateur.
