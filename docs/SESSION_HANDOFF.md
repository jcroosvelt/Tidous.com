# Reprise de session

- Fait : socle de l'API et de l'application Flutter (Phase 1), 16 tests API et 4 tests Flutter réussis, parcours Web vérifié dans Chromium.
- APK arm64 et armv7 compilés le 2026-12-26 (non déposés dans releases/ : pas d'API déployée ni de clé de signature). Jamais essayés sur un appareil.
- Commandes : voir DEPLOYMENT.md. Flutter 3.50.4 (/opt/flutter) et SDK Android (/opt/android) sont à réinstaller dans une nouvelle session.
- Session cloud : si Gradle échoue sur Maven Central, placer le miroir https://maven-central.storage-download.googleapis.com/maven2/ avant le portail Gradle (script dans /root/.gradle/init.d/).
- Écrans de la maquette codés (contenu DÉMO) ; base Neon « tidous » créée. La maquette (image) n'est pas versionnée.
- Phase 2, partie envoi : codée et testée en local (STORAGE_DIR + ffmpeg). Premier administrateur : `node --env-file=.env dist/scripts/grant-role.js <email> admin`.
- Fait ensuite : signalements, aperçu sans compte, photos, logo incrusté, tarifs créateur, offres mensuelle/annuelle, téléchargement, j’aime, commentaires, suivi, recherche, chaînes publiques, Shorts. 31 tests API, 7 tests Flutter.
- Fait ensuite : stories, notifications, messagerie chiffrée, lecteur Tidous, options des commentaires, enregistrements, partage d'une heure, protections, icônes, taux et commission, publication réservée aux créateurs. Puis : messages vocaux et stickers, sauvegarde de la clé de messagerie, suivi payant, suggestions sous les vidéos. Puis : galerie de publication à plusieurs médias. Puis : catégories retirées, publication sans validation préalable, signalement automatique. 50 tests API, 16 tests Flutter. Puis : téléchargement dans l'application, avantages de l'abonnement précisés, quatre langues, paiement des créateurs en administration et page « Mes revenus » avec le compte de paiement du créateur. 51 tests API, 20 tests Flutter.
- Fait ensuite : Studio créateur, listes de lecture, historique. 52 tests API, 22 tests Flutter.
- Fait ensuite : directs et appels vidéo payants avec LiveKit (D55 à D60), essayés avec un serveur LiveKit local et deux navigateurs. 62 tests API, 22 tests Flutter.
- Fait ensuite : monétisation (D61 à D67) : commandes, paiement de test, webhook signé, registre, remboursements, « Mes achats », finances. 68 tests API, 22 tests Flutter.
- Demande du propriétaire : faire ensuite les lots restants l'un après l'autre.
- Tout nouveau texte affiché ou message `Problem` de l'API doit être ajouté à `core/i18n/translations.dart`. Non traduits : les noms et données saisis par les personnes, les mots des stickers, les contenus DÉMO et les messages de validation automatique de l'API.
- Fait ensuite : renouvellement automatique, durée des appels, commandes privées (D68, D69), puis lot Social : temps réel, signalement d'un message, suspension de comptes (D70). 80 tests API, 22 tests Flutter.
- Prochaine action : lot Production (Phase 6). Les notifications poussées sur le téléphone restent BLOCKED (service de notification à configurer). Les migrations `0001` à `0021` sont appliquées à la base Neon « tidous » (2026-12-26) ; toute nouvelle migration doit y être appliquée aussi.
- Le cahier des charges (PDF « Master Prompt V2 ») n'est pas versionné, le dépôt étant public : le rejoindre à une nouvelle session.
- Lot Production commencé : hébergement choisi par le propriétaire = Vercel. Voir DEPLOYMENT.md, section Vercel. 81 tests API, 22 tests Flutter. Prochaine action : dès que les projets `tidous-api` et `tidous-web` existent, ajouter la réécriture et vérifier un premier déploiement.

## Vercel (27/12/2026)

Site et serveur en ligne et vérifiés (voir DEPLOYMENT.md, « Vercel »). Restent bloqués : envoi de fichiers (Bunny), appels et directs (LiveKit), paiements (comptes marchands), e-mails, notifications push, domaine. Compte administrateur à créer.

## Contrôle en 12 points (27/12/2026)

Fait et mis en ligne. Le propriétaire veut pouvoir le refaire plus tard (secrets, sécurité, isolation, formulaires, robots, HTTPS, confidentialité, téléphone, vitesse, liens et boutons, 404, Google). `apps/tidous_web` est le futur site sans Flutter ; il n'est pas encore déployé. Lot 1 (visiteur, accueil, lecture) vérifié dans Chromium, avec la confidentialité et la page 404 reprises du site actuel ; `npx vitest run` y contrôle les adresses et les traductions. Lot 2 (enregistrés, historique, listes, profil, paramètres, appareils, icône, notifications, stories, Shorts, « Ma chaîne ») vérifié de même. Lot 3 (publication et Studio, tarifs, adresse, abonnements, paiements de test, achats, commandes privées, revenus, administration, finances) vérifié de même. Lots 4 (messagerie chiffrée) et 5 (directs, appels vidéo payants) faits ensemble le 28/12/2026 et essayés avec deux comptes dans Chromium et un serveur LiveKit local (caméra simulée) ; pas essayés sur un téléphone, un iPhone ou avec LiveKit Cloud. `test/e2ee.test.ts` contrôle que le site lit ce que l'application chiffre (l'inverse a été vérifié le même jour) ; X25519 vient de `@noble/curves`, pour les navigateurs qui ne l'ont pas. `livekit-client` n'est chargé qu'à l'entrée dans une salle. Bascule faite le 28/12/2026 : `tidous-web.vercel.app` publie `apps/tidous_web`, avec en-têtes, référencement, pages simples, préférences partagées et espaces des créateurs (voir DEPLOYMENT.md). Essayée en local avec la construction de Vercel et des noms « tidous.com » simulés. Une personne qui avait ouvert la messagerie sur l'ancien site doit redonner son mot de passe de messagerie. Toute nouvelle fonction Web se code désormais dans `apps/tidous_web` (et dans Flutter pour Android). Ensuite : adresses et domaines des créateurs (voir PROJECT_STATUS).

## Adresses des créateurs (27/12/2026)

Codées (module `addresses`, migration 0023, écran « Mon adresse » dans le Studio, domaines dans l'administration). Inactives tant que tidous.com n'est pas acheté (voir DEPLOYMENT.md). Reprises dans `apps/tidous_web` le 28/12/2026.

## Lot Production (28/12/2026)

Fait : changement de mot de passe et suppression du compte (module `account`, Web et Flutter), conditions d'utilisation, accessibilité du site, `scripts/dev.sh`, `backup.sh`, `restore.sh`, surveillance et contrôle du site dans la CI, PRODUCTION.md. Bunny reporté à la demande du propriétaire. Suite : la liste de PRODUCTION.md dépend de comptes et de décisions du propriétaire. Pas de nouvelle migration.

Depuis le 28/12/2026, plus aucun contenu « DÉMO » : l'accueil montre les vraies publications ou dit qu'il n'y en a pas. L'administration a un journal (`/journal`, `GET /v1/admin/audit-logs`) ; une nouvelle action journalisée doit recevoir son libellé dans `pages/admin.tsx` et `audit_page.dart`.

Vérification complète du 2026-12-28 (site et application) : une vidéo illisible annonce « Lecture impossible » (Shorts)
ou montre une image cassée (stories) au lieu d’attendre sans fin ; « Mes tarifs » n’est proposé qu’aux créateurs
vérifiés ; l’écran Finances de l’application met deux cartes par ligne. L’application n’a pas été essayée sur un
vrai téléphone.

## Bunny (28/12/2026)

Codé côté serveur (`integrations/storage/bunny.ts`), site (`lib/upload.ts`, `lib/media.ts`, lecteur HLS chargé à la demande) et application (`upload_transfer.dart`). Essayé avec un faux Bunny : publication, traitement, lecture, aperçu visiteur, photo. **Non actif** tant que les variables de DEPLOYMENT.md, « Bunny », ne sont pas dans Vercel ; liste de contrôle au même endroit. Application non essayée sur un téléphone, aucun APK construit. Pas de nouvelle migration.

28/12/2026 (suite) : le propriétaire a ajouté `BUNNY_API_KEY` dans Vercel ; `/health` répond `"bunny":"prêt"`. Reste le contrôle réel (DEPLOYMENT.md, « Bunny ») : publier depuis un compte créateur non administrateur, car un administrateur ne valide pas sa propre pièce.

28/12/2026 (connexion Google) : code prêt (site et API), migration 0024 appliquée sur Neon. Inactive tant que `GOOGLE_CLIENT_ID` manque : en attente de l'identifiant client créé par le propriétaire. Android : à faire avec la clé de signature de l'APK.

28/12/2026 (suite) : identifiant client Google reçu et mis dans `services/api/vercel.json` (public). Reste à contrôler avec un vrai compte Google.
