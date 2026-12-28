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

## Vercel

État : configuration prête, **aucun déploiement fait ni vérifié**. La connexion Vercel utilisée ne permet pas de créer un projet (403).

À savoir avant la mise en ligne :
- Le plan Hobby est réservé à un usage non commercial : Tidous vend des abonnements et demande le plan Pro.
- Faire confirmer par écrit au support Vercel qu'un service de contenu pour adultes avec vérification d'âge est accepté (règles d'utilisation à lire avant).
- Sans Bunny, l'envoi de vidéos et de photos répond « pas encore activé » (et une requête vers l'API est limitée à 4,5 Mo).

Deux projets, importés du même dépôt GitHub :

| Projet | Root Directory | Variables |
|---|---|---|
| `tidous-api` | `services/api` | `APP_ENV=staging`, `TIDOUS_DATABASE_URL` (connexion à la base Neon de Tidous ; prioritaire sur `DATABASE_URL`, le temps réel en déduit l'adresse sans `-pooler`), `JWT_SECRET`, `CRON_SECRET` (32 caractères aléatoires chacun), `TRUSTED_PROXY_HOPS=1`, `WEB_ORIGINS` (adresse du site) |
| `tidous-web` | `apps/tidous_flutter` | aucune |

Depuis le 28/12/2026, `tidous-web` publie le site `apps/tidous_web` (sans Flutter). Son dossier racine reste `apps/tidous_flutter` : `vercel.json` et `vercel-build.sh` y construisent le nouveau site, ce qui demande l'option « Include source files outside of the Root Directory ». Les variables `API_URL` et `REALTIME_URL` ne servent plus : l'adresse du serveur est celle de la réécriture `/v1` de `vercel.json`, aussi utilisée pour le temps réel (qu'une réécriture Vercel ne relaie pas). Revenir à l'ancien site : « Instant Rollback » dans Vercel, ou annuler le commit de la bascule. Le dossier `apps/tidous_flutter` garde les pages simples, les traductions et les images que le site reprend.

Les secrets se saisissent dans Vercel, jamais dans le dépôt ni dans une discussion.

Reste à faire après création :
1. Ajouter dans `apps/tidous_flutter/vercel.json` la réécriture `/v1/(.*)` vers l'API : le cookie de session exige que le site et l'API partagent la même adresse tant que le domaine n'est pas acheté.
2. Vérifier un premier déploiement : compilation NestJS et Flutter, temps réel, détection du pays (gourdes en Haïti) derrière la réécriture, tâche quotidienne.
3. La tâche programmée tourne une fois par jour ; avec le plan Pro, la passer à toutes les 10 minutes. Les appels à durée dépassée sont aussi fermés quand un appareil interroge l'API.
4. La limite de débit est tenue en mémoire, donc par instance : à compléter par le pare-feu Vercel.

### Vérifier après un déploiement

- `/health` du serveur répond `{"status":"ok"}`. Sinon le champ `detail` nomme la cause (variable manquante, mauvaise base).
- Le serveur refuse de démarrer sur une base qui ne contient pas les tables de Tidous.
- Vérifié en ligne le 27/12/2026 : inscription, connexion, profil, renouvellement de session, listes, déconnexion, origine du site, refus d'un jeton faux en temps réel. Non vérifié : messages en direct entre deux comptes, détection d'Haïti, tâche quotidienne.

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
