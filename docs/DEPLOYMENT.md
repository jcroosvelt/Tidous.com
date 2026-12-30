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

1. Compiler (sur demande seulement), un seul APK pour tous les Android (les deux ARM, Android 7 ou plus, environ 33 Mo) :
   `flutter build apk --release --target-platform android-arm,android-arm64 --split-debug-info=<dossier> --dart-define=API_URL=https://tidous-api.vercel.app --dart-define=PUBLIC_URL=https://tidous-web.vercel.app`
2. Retirer les processeurs en trop (`zip -d app.apk 'lib/x86_64/*'`), puis `zipalign -z -f 4` et signer avec la clé définitive (`apksigner`), ou déposer l'APK dans `releases/` et pousser : le workflow « Signer les APK » le re-signe.
   Ne pas utiliser `--split-per-abi`, qui change le numéro de version. Chaque nouvelle version doit augmenter le numéro après « + » dans `pubspec.yaml`.
3. Secrets GitHub à créer une fois : `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`.

La clé définitive a été créée le 29/12/2026 (alias `tidous`, RSA 4096, valable jusqu'en 2054) et remise au propriétaire. **Ne pas en créer une autre** : une application installée ne se met à jour qu'avec la même clé. Ni la clé ni son mot de passe ne vont dans Git. Empreintes (publiques) :

- SHA-1, pour le client Android « Connexion Google » : `FF:01:7D:9C:4C:AD:36:72:CF:5A:D2:4E:B0:4E:15:77:0B:53:90:A3`
- SHA-256, pour les liens ouverts dans l'application : `58:E4:A9:10:2B:65:D3:50:11:33:74:80:DF:28:63:BC:2D:75:8F:62:C0:D9:33:CF:01:56:DF:F0:17:A3:85:E0`

| Environnement | Base | Services externes |
|---|---|---|
| local | PostgreSQL 16 et Redis locaux | bacs à sable, ffmpeg |
| staging | branche Neon dédiée | comptes de test |
| production | branche Neon principale protégée | comptes réels |

Secrets : variables d'environnement côté serveur, jamais dans Git. Les réglages sont décrits dans `services/api/.env.example`.

## Versions de l'application et mise à jour dans l'app (30/12/2026)

L'administration dépose chaque APK signé dans « Versions de l'application » (site ou app). Le serveur vérifie le paquet, la clé de signature et le numéro de version, puis le garde en attente. Le robot `.github/workflows/publier-app.yml` (`scripts/publier-app.sh`), toutes les 15 minutes, le met dans les « Releases » GitHub, le signale au serveur (qui vérifie sur GitHub) et supprime la version précédente. Les applications installées reçoivent alors une notification et un bouton, téléchargent le fichier, vérifient son empreinte et l'installent.

- Site : pas de PWA, sauf sur iPhone et iPad (ajout à l'écran d'accueil, nécessaire aussi à leurs notifications).
- Aucun jeton ni variable à ajouter. GitHub retarde parfois le robot et le suspend après 60 jours sans activité sur le dépôt (onglet Actions, « Enable workflow »).
- Le dépôt est public : le fichier publié est téléchargeable par tout le monde.
- Chaque APK publié doit avoir un numéro de version plus grand (`version:` dans `pubspec.yaml`, après le « + »).
- Android demande une fois l'autorisation d'installer depuis Tidous. Sur Android 12 et plus, les mises à jour suivantes peuvent se faire sans fenêtre ; avant, Android affiche toujours « Installer ».
- Non vérifié sur un téléphone réel : l'installation depuis l'app.

## Ouvrir les liens partagés dans l'application Android (BLOCKED : domaine)

1. Acheter `tidous.com` (ou changer `linkHost` dans `android/app/build.gradle.kts`), héberger le Web et construire avec `--dart-define=PUBLIC_URL=https://tidous.com`.
2. `apps/tidous_web/public/.well-known/assetlinks.json` porte déjà l'empreinte de la clé définitive : il sera servi à `https://tidous.com/.well-known/assetlinks.json` dès que le domaine pointera sur `tidous-web`.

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

## Bunny : vidéo et stockage (réglé, contrôle réel à faire)

Depuis le 28/12/2026, `/health` en ligne répond `"bunny":"prêt"` : le compte est relié et réglé. **Aucune publication réelle n'a encore été vérifiée** : ne rien annoncer comme fonctionnel avant le contrôle ci-dessous.

Avant de payer : faire confirmer par écrit au support Bunny que le contenu pour adultes avec vérification d'âge est accepté.

### Activation : une seule variable

1. Copier la clé du compte Bunny (`https://dash.bunny.net/account/api-key`).
2. Dans le projet Vercel `tidous-api`, créer la variable `BUNNY_API_KEY` avec cette valeur (jamais dans le dépôt ni dans une discussion), puis publier de nouveau.

Au démarrage, le serveur (`integrations/storage/bunny-setup.ts`) choisit la bibliothèque « Tidous… » ou la crée, retire son filigrane (le logo est dessiné par le lecteur), active le MP4, le webhook, les liens signés et les requêtes d'un autre domaine, bloque la lecture par les pages de Bunny, et crée une zone de fichiers privée. `/health` répond alors `"bunny":"prêt"`, ou `"bunny":"erreur : …"` avec l'étape en échec.

Cette clé donne tous les droits sur le compte Bunny. Pour s'en passer, fournir à la place `BUNNY_STREAM_LIBRARY_ID`, `BUNNY_STREAM_API_KEY`, `BUNNY_STREAM_CDN_HOSTNAME`, `BUNNY_STREAM_TOKEN_KEY`, `BUNNY_STORAGE_ZONE`, `BUNNY_STORAGE_PASSWORD` (et `BUNNY_STORAGE_HOSTNAME` hors région par défaut), et faire les réglages ci-dessus à la main.

### Contrôle avec le vrai compte

1. Publier une vidéo depuis le site puis depuis l'application ; elle passe en ligne après le traitement.
2. La lire sur le site et sur un téléphone ; vérifier le logo, et le pseudo au milieu à droite.
3. Publier une photo (logo et pseudo incrustés) et une story de plus de 2 minutes (refusée).
4. Ouvrir un lien de vidéo sans son jeton : il doit être refusé.
5. Télécharger avec un compte abonné à Tidous.
6. Envoyer une pièce d'identité et la voir en administration.

À savoir : le logo et le pseudo des vidéos sont affichés par le lecteur, ils ne sont pas dans le fichier téléchargé. Le filigrane de Bunny se règle en pourcentage de chaque image, le même pour toute la bibliothèque : il devient géant ou déformé sur les vidéos verticales. Une vidéo mise en ligne avant le retrait garde l'ancien filigrane : la supprimer et la republier. Les photos et les messages vocaux passent par le serveur, limité à 4 Mo par fichier ; le site et l'application réduisent les photos avant l'envoi.

## Connexion Google (site et application)

1. Chez Google (`console.cloud.google.com`) : créer un projet, remplir « Branding », créer un client OAuth de type « Application Web » avec l'origine `https://tidous-web.vercel.app`, puis publier l'application (« Audience »).
2. Donner l'identifiant client (`….apps.googleusercontent.com`, public) dans `GOOGLE_CLIENT_ID` du projet API (`services/api/vercel.json`). Aucun secret client n'est utilisé.
3. Contrôler : créer un compte avec Google, puis relier un compte existant (le mot de passe est demandé une fois).

Un compte créé avec Google n'a pas de mot de passe : « Paramètres → Changer mon mot de passe » permet d'en définir un (nécessaire pour l'application Android). Sur Android, l'application ouvre la fenêtre de comptes du téléphone, avec l'identifiant Web donné par `/v1/context` ; un client OAuth « Android » (paquet `com.tidous.app`, SHA-1 de la clé définitive ci-dessus) a été créé chez Google le 29/12/2026. Elle ne fonctionne donc que sur un APK signé avec cette clé ; essai sur téléphone à faire. À l'achat du domaine, ajouter `https://tidous.com` aux origines chez Google.

## MonCash, NatCash et carte : Pay'm (PlopPlop) (29/12/2026)

Documentation du fournisseur : <https://plopplop.solutionip.app/paiement-doc>.

- Serveur : variable `PLOPPLOP_CLIENT_ID` du projet Vercel `tidous-api` (l'identifiant marchand, `pp_…`), puis redéployer. Le `client_secret` n'est pas demandé : il ne sert qu'aux retraits et aux webhooks.
- Carte bancaire : affichée « indisponible » tant que PlopPlop ne l'a pas ouverte. Ensuite, ajouter `PLOPPLOP_CARD=active` au même projet et redéployer.
- Publication : chaque projet ne reconstruit que si ses propres dossiers ont changé (`ignoreCommand` de son `vercel.json`) ; un nouveau déploiement du même commit reconstruit toujours.
- Contrôle : `GET /v1/payments/config` doit répondre `"available":true` avec les trois moyens.
- Il faut aussi un taux de change en administration : tout est encaissé en gourdes (20 HTG au minimum).
- Pas de mode d'essai : chaque essai est un vrai paiement. Pas de prélèvement automatique : les abonnements ne se renouvellent pas seuls.
- Le serveur interroge `api/paiement-verify` (application ouverte, « Mes achats », tâche quotidienne). La page de retour et la `webhook_url` sont réglées pour tout le compte marchand, partagé avec un autre site : Tidous n'en dépend pas et ne les demande pas.
- Références des commandes : `TD-` suivi du numéro de commande.
- Carte (Square) : montant converti en dollars au taux de PlopPlop. À vérifier avec un vrai paiement que `paiement-verify` annonce bien le montant en gourdes ; sinon la commande reste en attente et apparaît dans « erreurs » des finances.

## Notifications sur le téléphone (29/12/2026)

Projet Firebase dédié `tidous-51b55` (rien d'autre dedans), application Android `com.tidous.app`.

- Application : `apps/tidous_flutter/android/app/google-services.json` (identifiants publics, présents dans tout APK).
- Serveur : variable **secrète** `FIREBASE_SERVICE_ACCOUNT` du projet Vercel `tidous-api`, le fichier JSON du compte de service entier. Ne jamais le mettre dans le dépôt.
- Contrôle : `GET /v1/push/config` doit répondre `{"available":true,"projectId":"tidous-51b55"}`. `available:false` avec un `projectId` : Google refuse la clé ; `projectId:null` : variable absente ou illisible.
- Texte envoyé : court, sans titre de publication ni extrait de message ; avec une icône discrète, personne n'est nommé. L'en-tête de la notification reste « Tidous » (nom de l'application, imposé par Android).
- Le site n'envoie pas de notifications ; il garde sa liste d'avis.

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
