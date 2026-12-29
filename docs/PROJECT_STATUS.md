# État du projet

Dernière mise à jour : 2026-12-29

## Audit initial (Phase 0)

**Dépôt** : un seul commit, un `README.md` d'une ligne. Aucun code, dépendance, CI ou secret. Rien à préserver ni à migrer. Le dépôt GitHub est **public**.

**Environnement de développement (session cloud)**

| Outil | État |
|---|---|
| Node 22.24, npm 10.9, pnpm 10.28 | présents |
| PostgreSQL 16 (serveur et client), Redis 7.0, ffmpeg 6.1 | présents |
| Flutter / Dart | absents ; Flutter 3.50.4 stable téléchargeable |
| SDK Android | absent ; hôte de téléchargement joignable, installation non testée |
| Docker | client présent, démon non démarré |

Limite : aucun appareil ou émulateur Android n'a été testé. Les tests sur appareil réel demanderont une autre machine ou la CI.

**Services existants** : une organisation Neon (offre gratuite) et une équipe Vercel (Hobby). Aucun projet Neon Tidous ; les projets existants ne seront pas réutilisés. Aucun fournisseur vidéo, stockage, paiement, e-mail ou RTC n'est configuré pour Tidous.

## Modules

Statuts : NOT_STARTED, IN_PROGRESS, BLOCKED, TESTING, DONE.

| Phase | Module | Statut | Reste à faire |
|---|---|---|---|
| 0 | Audit, plan, décisions | DONE | — |
| 1 | API : comptes, sessions, profils, rôles, blocage, audit, cookies, devise | TESTING | déploiement et base Neon |
| 1 | Flutter : thème, routage, comptes, mot de passe, profil, appareils, cookies | TESTING | essai sur appareil |
| 1 | Écrans de la maquette (accueil, menu, lecteur, Shorts, direct, discussion, explorer) | TESTING | branchés sur le serveur ; contenu fictif retiré |
| 2 | Envoi de vidéos, traitement, lecture, fil des nouveautés (stockage local) | TESTING | Bunny Stream/Storage configuré en production ; reprise d'envoi interrompu pour les vidéos avec Bunny |
| 2 | Personnes filmées : pièce d’identité seule, vérifiée une fois par un administrateur | TESTING | essai des pièces PDF sur téléphone |
| 2 | Photos, logo incrusté, signalements, aperçu sans compte | TESTING | Bunny ; mêmes règles pour les directs |
| 2 | Studio créateur, historique | TESTING | essai sur appareil ; vrai volume |
| 2 | Statistiques du créateur, tendances | TESTING | essai sur appareil ; vrai volume |
| 6 | Page d’aide | TESTING | essai sur appareil |
| 6 | Nous contacter | TESTING | essai sur appareil ; aux visiteurs sans compte, réponse par e-mail hors de Tidous |
| 6 | Aspect et textes (audit « effet IA ») | TESTING | essai sur appareil |
| 2 | Photo de profil et bannière, reprise de lecture, publication programmée | TESTING | essai sur appareil Android ; vrai volume |
| 3 | Prix des créateurs, accès gratuit/abonnés/payant, offres mensuelle et annuelle, téléchargement, paiement mensuel des créateurs noté en administration | IN_PROGRESS | paiement MonCash, NatCash et carte par Pay'm (voir ci-dessous) ; les droits ne sont accordés que par un administrateur |
| 2 | J’aime, commentaires, suivi, vues, recherche, chaînes publiques, Shorts | TESTING | hébergement et vrai volume ; modération des commentaires signalés |
| 2 | Page de profil façon réseau social (site et application) | TESTING | essai sur téléphone réel par le propriétaire |
| 1 | Vérification e-mail, mot de passe oublié | BLOCKED | domaine et fournisseur e-mail ; écrans Flutter |
| 1 | Âge et consentement des personnes filmées | IN_PROGRESS | tables et contraintes faites ; envoi des pièces (Bunny), contrôle et blocage de publication en Phase 2 |
| 3 | Commandes, paiement de test, webhook, registre, remboursements, finances | TESTING | hébergement ; rapprochement avec les relevés de Pay'm |
| 3 | MonCash, NatCash, carte (Pay'm PlopPlop) | TESTING | `PLOPPLOP_CLIENT_ID` dans Vercel et taux de change ; un vrai paiement de chaque moyen (pas de mode d'essai) |
| 4 | Stories, notifications dans l'application | TESTING | notifications poussées sur le téléphone |
| 4 | Messagerie chiffrée de bout en bout, temps réel (WebSocket), signalement d'un message | TESTING | essai sur appareil et hébergement |
| 4 | Suspension et rétablissement de comptes (anti-abus) | TESTING | — |
| 3 | Renouvellement automatique, durée des appels, commandes privées | TESTING | paiement réel ; pas de prélèvement automatique chez Pay'm |
| 3 | Taux de change, commission de la plateforme (réglages) | TESTING | la commission ne sera prélevée qu'avec les paiements |
| 2 | Protection : téléchargement, captures, partage d'une heure, icônes discrètes | TESTING | essai sur un appareil Android ; DRM chez l'hébergeur vidéo |
| 1 | Connexion Google dans l'application Android | TESTING | essai sur téléphone avec l'APK signé par la clé définitive |
| 4 | Notifications sur le téléphone (application Android) | TESTING | clé `FIREBASE_SERVICE_ACCOUNT` dans Vercel à contrôler ; essai sur téléphone avec l'APK ; site (Web Push) : essai sur un vrai navigateur après mise en ligne |
| 5 | Directs et appels vidéo payants (LiveKit) | TESTING | LiveKit activé en production le 29/12/2026, direct réel pas encore constaté ; essai sur téléphone et réseau mobile ; sonnerie application fermée ; paiement réel |
| 6 | Production : surveillance, sauvegarde, CI, accessibilité, conditions, suppression de compte | TESTING | liste de [PRODUCTION.md](PRODUCTION.md) : plan Vercel, juriste, Bunny, comptes marchands, e-mail, domaine |

## Limites connues

- La date de naissance est déclarée par l'utilisateur : ce n'est pas une vérification d'identité.
- Limites contre les robots comptées en base pour les routes sensibles (20 essais ou moins) ; la limite générale reste en mémoire, propre à chaque instance. Pas de CAPTCHA.
- Pas de vérification d'e-mail active : l'inscription révèle qu'une adresse est déjà utilisée.
- La politique de confidentialité est rédigée (à faire relire par un juriste). Les conditions d'utilisation sont rédigées (à faire relire par un juriste).
- Les fichiers d'une publication supprimée (ou d'un compte supprimé) sont effacés 30 jours après par la tâche quotidienne. Les publications supprimées avant la migration `0026` gardent leurs fichiers.
- La lecture d'un PDF dans l'application Android est compilée mais pas encore essayée sur un téléphone.
- Avec Bunny, les vidéos partent en morceaux et reprennent après une coupure ; un envoi interrompu par la fermeture de la page recommence.
- La base Neon « tidous » a les migrations `0001` à `0030`.
- Appels et directs : LiveKit est configuré en production (`/v1/communication/config`) ; aucun direct réel n'a encore été constaté. Pas de cadeaux.
- Un appel acheté et jamais fait n'est pas remboursé automatiquement. Les appels et directs ne sont pas enregistrés : la modération d'un direct se fait pendant le direct.
- Messagerie : sans le mot de passe de messagerie, un nouveau téléphone ne lit pas les anciens messages ; un mot de passe faible pourrait être deviné par qui détient la base. L'équipe ne lit que le texte qu'une personne joint à un signalement, sans pouvoir le vérifier. L'interdiction des liens est appliquée par l'application, le serveur ne pouvant pas lire les messages. Sur le Web, le chiffrement dépend du code servi par le site.
- Captures d'écran : un navigateur ne permet pas de les interdire ; filmer l'écran reste toujours possible.
- Téléchargement : un utilisateur outillé peut encore enregistrer un contenu qu'il a le droit de voir ; seul un DRM le bloquerait.
- APK 1.0.0 compilé le 29/12/2026 et signé avec la clé définitive (Android 7 ou plus), en trois fichiers : téléphone 20 Mo, ancien téléphone 18 Mo, Intel 22 Mo ; pas encore essayé sur un appareil.
- Windows, Mac, Linux, iPhone : pas d'APK ; le site s'installe comme application (menu « Installer l'application » quand le navigateur le propose).
- Contrôle en 12 points (27/12/2026) : secrets, sécurité, isolation entre comptes, formulaires, robots, HTTPS, confidentialité, téléphone, vitesse, boutons et liens, page 404, Google. 89 tests API, 25 tests Flutter. 
- Adresses des créateurs (27/12/2026) : `pseudo.tidous.com` et domaine personnel pour les créateurs vérifiés d'au moins 1000 abonnés. Codé et testé en local (93 tests API, 26 tests Flutter, ouverture par l'adresse simulée dans Chromium). BLOCKED pour la mise en service : tidous.com n'est pas acheté.
- Sécurité de l'argent (29/12/2026) : voir D108 à D111. 156 tests API, 45 tests Flutter, essai du paiement et de l'administration dans Chromium. Aucun paiement réel confirmé à ce jour dans la base ; aucun audit par un tiers.

## Écarts avec le cahier des charges (vérifiés dans le code le 29/12/2026)

Non codé :

- Direct programmé à l'avance.
- Rediffusion (enregistrement) d'un direct.
- Sous-titres des vidéos.
- Écrans de vérification de l'adresse e-mail (les routes existent).
- Modifier ou supprimer un message envoyé.
- Effacement automatique des logos déjà présents dans une vidéo envoyée.
- Sonnerie d'un appel quand l'application est fermée.

Partiel :

- Tâches de fond : une tâche quotidienne, sans file d'attente ni Redis.
- Surveillance : disponibilité, et notification aux administrateurs sur une erreur imprévue du serveur ; pas de suivi d'erreurs du site ni de l'application.
- Paiements : pas de rapprochement avec les relevés du fournisseur ; pas de prélèvement automatique chez Pay'm ni PlopPlop (un rappel est envoyé 3 jours avant la fin d'un abonnement).
- Tests : un parcours de bout en bout sur le serveur (`scenario.test.ts`) ; pas de parcours à l'écran, d'essai sur téléphone ni de test de charge.
- Structure Flutter : découpage `data` / `presentation`, couche `domain` presque absente ; pas de dossier `packages/`.

Écarté à la demande du propriétaire : catégories, listes de lecture, codes promo, appels audio, retrait d'argent depuis le site.
