# Décisions

## Prises par le propriétaire (2026-12-26)

| Id | Décision |
|---|---|
| D1 | Contenus adultes acceptés, avec vérification de l'âge et du consentement des personnes filmées |
| D2 | Gourdes (HTG) pour les connexions depuis Haïti (selon l'adresse IP), dollars américains (USD) ailleurs |
| D3 | Budget : non abordé pour le moment |
| D4 | Domaine pas encore acheté (tidous.com disponible selon le propriétaire) |
| D5 | Bunny pour la vidéo et le stockage ; Mux pour les directs, remplacé (par ex. Cloudflare Stream) s'il n'accepte pas |
| D6 | Paiement : MonCash et NatCash d'abord, puis carte bancaire |
| D7 | Cookies à prévoir |
| D8 | APK compilés dans la session de développement, signés ensuite sur GitHub |
| D9 | APK seulement sur demande, universel (tous téléphones) et léger |
| D10 | Interface selon la maquette fournie (thème sombre, rose, violet, bleu) |
| D11 | Coder les fonctions avant de brancher les services ; fournir des captures d'écran à chaque étape |
| D12 | Utiliser partout le vrai logo fourni (et non le symbole de la maquette) ; sur fond sombre, le bleu devient blanc |
| D13 | L'âge est vérifié par un administrateur uniquement ; les modérateurs ne voient ni noms ni pièces |
| D14 | Pas de consentement signé : la pièce d'identité suffit. Le créateur fait vérifier la sienne une seule fois ; chaque autre personne filmée, une fois |
| D15 | Toute publication peut être signalée, même sans compte |
| D16 | Sans compte : aperçu seulement (10 s au plus) ; la vidéo entière demande une connexion. La majorité est demandée au visiteur (voir D41) |
| D17 | Contenus gratuits, réservés aux abonnés du créateur, ou à l'unité ; le créateur fixe ses prix en HTG et en USD |
| D18 | Abonnement Tidous mensuel et annuel : permet de télécharger vidéos et photos |
| D19 | Logo Tidous (réduit d'un quart) en haut à droite de chaque vidéo et photo ; pseudo du créateur en Poppins, 8 pt vu sur téléphone, à droite : en bas sur une photo, au milieu sur une vidéo |
| D20 | Suivre un créateur est gratuit s'il n'a pas fixé d'abonnement ; sinon il faut être abonné |
| D21 | Un reel dure 90 s au plus (voir D116) |
| D22 | Une vue est comptée une fois par compte, hors auteur ; un commentaire peut être retiré par son auteur, l'auteur de la publication ou l'équipe |
| D23 | Remplacée par D41 |
| D24 | Seul un créateur (pièce validée par un administrateur) publie et met des stories. Les autres comptes aiment, commentent, regardent et suivent (selon D20) |
| D25 | Story : 24 h après sa mise en ligne, vidéo de 2 min au plus, mêmes règles qu'une publication (D42, D43) |
| D26 | Messagerie chiffrée de bout en bout ; seuls les abonnés d'un créateur et les autres créateurs vérifiés peuvent lui écrire |
| D27 | Téléchargement réservé à l'abonnement Tidous. Fichier complet servi au lecteur seulement, liens courts liés au compte, nom du spectateur en filigrane dans le lecteur |
| D28 | Captures d'écran réservées aux abonnés Tidous : bloquées sur Android ; sur le Web, seulement dissuadées (aucun navigateur ne permet de les interdire) |
| D29 | Un lien partagé expire au bout d'une heure |
| D30 | Les abonnés choisissent une icône discrète (calculatrice, météo, notes, boussole) |
| D31 | Les administrateurs fixent les prix des offres, le taux HTG/USD et la part de Tidous sur les revenus des créateurs |
| D32 | En Haïti, les prix s'affichent en HTG et en USD ; un prix en gourdes laissé vide suit le taux |
| D33 | À l'inscription, on demande un pseudo (pas de nom réel) |
| D34 | Messages : texte, message vocal (2 min), stickers, émoticônes. Ni média ni lien |
| D35 | Un nouveau téléphone retrouve les conversations avec un mot de passe de messagerie, inconnu de Tidous |
| D36 | Tidous n'est pas destiné aux boutiques d'applications |
| D37 | Bouton télécharger dans le lecteur : un abonné Tidous télécharge, les autres vont à la page d'abonnement |
| D38 | Sous une vidéo : le dernier commentaire et « Voir plus », puis 10 autres vidéos et « Voir plus » |
| D39 | Captures d'écran et icônes : abonnement Tidous, pas l'abonnement à un créateur |
| D40 | Publier comme sur Facebook : galerie intégrée (Android ; sélecteur du navigateur sur le Web), jusqu'à 10 photos et vidéos, « Continuer », puis les détails. Elles forment une seule publication, validée média par média |
| D41 | Aucune catégorie (remplace les décisions sur les catégories) ; l'âge est demandé à l'entrée et à l'inscription |
| D42 | Pas de validation par publication : mise en ligne dès que les identités sont vérifiées ; l'administration ne traite que les identités et les signalements |
| D43 | Signalement automatique : un mot surveillé (liste modifiable en admin) dans le titre ou la légende retient la publication jusqu'à la décision |
| D44 | Vidéos proposées en grille : 2 par ligne sur téléphone, 4 sur tablette, 6 sur ordinateur |
| D45 | Quatre langues : français, anglais, espagnol, portugais. Celle de l'appareil au premier lancement (français sinon), puis au choix (entrée et Paramètres). La phrase française sert de clé dans `core/i18n/translations.dart` ; un test refuse tout texte sans traduction |
| D46 | Le téléchargement se fait dans l'application, sans ouvrir de navigateur, et reste refusé par le serveur sans abonnement. Aucune page de l'application ne s'ouvre dans un navigateur, sauf la future connexion Google (pas encore faite) |
| D47 | Les créateurs sont payés chaque mois, entre le 25 et le 5. Choix d'implémentation à confirmer : la période d'un mois va du 25 précédent au 24 inclus (heure d'Haïti). L'argent est envoyé hors de l'application (MonCash, NatCash, virement), puis noté dans l'administration avec son numéro de transaction, une seule fois par période ; possible encore après le 5 (marqué « en retard »). La part de Tidous est celle en vigueur à la vente. Seules les ventes confirmées par l'administrateur comptent (« l'abonné a payé ») ; un abonnement offert ne rapporte rien ; les abonnements Tidous ne sont pas partagés |
| D48 | Le créateur choisit son moyen de paiement : MonCash ou NatCash (nom, numéro), virement (nom, banque, compte), Western Union (nom sur la pièce, ville et pays, téléphone) ou autre (service, nom, identifiant). Jamais de numéro de carte : il est refusé. Le compte utilisé est recopié sur chaque paiement noté |
| D49 | La liste de départ des mots surveillés couvre le français, le créole, l'anglais, l'espagnol et le portugais ; tous les mots s'appliquent à toute publication, quelle que soit la langue (migration 0014) |
| D50 | Un lien partagé s'ouvre dans l'application Android si elle est installée (liens d'application sur `tidous.com`) ; actif seulement avec le domaine et la clé de signature |
| D51 | Historique séparé des vues : l'effacer ne change pas les compteurs |
| D52 | (Remplacée par D96.) Tout compte connecté a des listes de lecture privées ; seul un créateur vérifié peut en rendre une publique, et son titre refuse les mots surveillés |
| D53 | Un titre ou une légende modifiés repassent par les mots surveillés : la publication quitte le fil jusqu'à la décision de l'administration ; sa date de mise en ligne est conservée |
| D54 | Une modification s'applique à tous les médias publiés ensemble |

## Ouvertes

- Société : pays d'immatriculation (conditionne la carte bancaire et les obligations légales).
- Mux : ses [conditions](https://www.mux.com/terms) visent les contenus « obscènes » ; demander un accord écrit avant tout direct adulte.
- Vérification d'identité : fournisseur à choisir ou contrôle manuel.

## Choix techniques (appliqués en Phase 1 pour le socle)

| Sujet | Proposition | Pourquoi | Alternative | Limite / risque |
|---|---|---|---|---|
| API | NestJS (adaptateur Fastify), TypeScript | Modules, injection, gardes et OpenAPI conviennent à un monolithe modulaire d'une trentaine de domaines | Fastify seul : plus léger, plus de conventions à écrire | Code plus verbeux |
| Accès SQL | Migrations SQL écrites à la main, requêtes typées avec Kysely | Contraintes et index maîtrisés, SQL lisible | Prisma ou Drizzle | Types à synchroniser avec le schéma |
| Base | Neon PostgreSQL, projet dédié | Demandé ; branches de test | PostgreSQL auto-hébergé | Mise en veille (démarrage à froid), 1 Go sur l'offre gratuite |
| Auth | Intégrée à l'API : argon2id, jeton d'accès court, refresh rotatif haché | Correspond aux tables `users` et `sessions` | Service d'auth géré | La sécurité est à notre charge |
| Files et cache | Redis + BullMQ | Reprises et états des jobs | File dans PostgreSQL | Un service de plus à exploiter |
| Flutter | Riverpod, go_router, dio | Peu de code répétitif, testable | Bloc | — |
| Plateformes | Android et Web ; iOS plus tard | Demandé par le cahier des charges | — | Compatibilité Web des plugins (upload, RTC, lecteur) à vérifier un par un |
| Vidéo | Interface `VideoProvider` : ffmpeg local en développement (vrai transcodage HLS), Bunny Stream et Bunny Storage en production ; directs : Mux | Choix du propriétaire | Cloudflare Stream, Mux | Voir INTEGRATIONS.md |
| Appels | LiveKit | Open source, auto-hébergeable, SDK Flutter | Agora, WebRTC direct + coturn | Coût au participant-minute |
| Paiement | Interface `PaymentProvider` avec bac à sable ; MonCash, NatCash, puis carte | Aucun fournisseur supposé disponible | — | Peut retarder la Phase 3 |

## Temps réel : LiveKit, limité aux besoins de Tidous (2026-12-26)

Cadrage selon le document « Architecture LiveKit modulaire » remis par le propriétaire.

| # | Décision |
|---|---|
| D55 | Deux modules seulement, désactivés par défaut : appel vidéo à deux et direct d'un créateur (`COMMUNICATION_MODULES=video,live`). Ni appel audio, ni réunion de groupe, ni enregistrement, ni OBS. |
| D56 | L'appel vidéo à deux est payant au profit du créateur (demande du propriétaire). Le créateur fixe le prix d'un appel ; un achat donne un appel, valable un an ; la part de Tidous s'applique. Aucun appel entre comptes ordinaires. |
| D57 | L'appel est consommé quand les deux personnes sont dans la salle. Si le créateur raccroche dans les 30 premières secondes, il reste dû. |
| D58 | Direct gratuit ou réservé aux abonnés du créateur. Les spectateurs ne diffusent pas. Les messages passent par l'API. Le créateur exclut ; les signalements vont à la modération. |
| D59 | LiveKit remplace Mux et Cloudflare Stream pour les directs (chaque spectateur est un participant WebRTC). Si l'audience devient grande, ajouter une sortie de diffusion (Egress) sans changer les droits. |
| D60 | Hébergement : LiveKit Cloud ou serveur propre, choisi par la seule configuration (`LIVEKIT_URL`, clés). |

## Monétisation (2026-12-26)

| # | Décision |
|---|---|
| D61 | Une commande, puis une confirmation signée du fournisseur (webhook) : seul le serveur ouvre l'accès. Le prix vient toujours du serveur. |
| D62 | Paiement de test (`PAYMENT_SANDBOX_SECRET`), signalé à l'écran, refusé au démarrage en production. Toute personne qui y accède obtient les contenus sans payer : ne pas l'activer sur un site public. |
| D63 | Abonnements (Tidous et créateurs) renouvelés automatiquement, annulables à tout moment dans « Mes achats » ; l'accès reste jusqu'à la fin de la période payée. Jamais plus cher que le prix accepté. Trois refus à un jour d'intervalle arrêtent l'abonnement. |
| D64 | Revenus des créateurs dans un registre que la base refuse de modifier ou d'effacer ; une correction est une écriture contraire. |
| D65 | Remboursement par un administrateur : l'argent est rendu hors de l'application, l'accès retiré. La part du créateur est retenue sur sa plus ancienne période non payée, sinon sur ses ventes suivantes. |
| D66 | Comptes en dollars ; un achat en gourdes garde son montant payé. L'écart de change est porté par la plateforme. |
| D67 | Pas de tables `products` ni `coupons` : les prix sont ceux des publications, créateurs et offres. Le renouvellement ne s'applique qu'aux fournisseurs qui savent prélever seuls ; seul le paiement de test le fait aujourd'hui, MonCash et NatCash restent à vérifier. |
| D68 | Le créateur fixe la durée de son appel vidéo avec son prix (1 à 180 minutes). La durée achetée ne change plus ; le serveur met fin à l'appel. |
| D69 | Commandes privées : le client décrit sa demande (texte lisible par l'équipe, mots surveillés), le créateur qui les accepte propose prix et délai, le client paie, puis le créateur livre à lui seul. Les médias passent par la publication ordinaire (identités vérifiées). La vente n'entre dans les revenus qu'à la livraison ; un retard se règle par remboursement de l'équipe. |
| D70 | Temps réel par WebSocket (`/v1/realtime`) : la base annonce les changements (`LISTEN/NOTIFY`), le serveur ne transmet aucun contenu et l'application relit par l'API. Un message signalé est joint en clair par la personne qui signale. Un compte suspendu ne se connecte plus et ses publications sont masquées, sans rien effacer. |

## Accueil Web en HTML simple

_Ne vaut plus pour le site depuis D78 ; `apps/tidous_flutter/web/index.html` ne sert plus qu'à une construction Web de Flutter._

Le moteur de Flutter Web pèse environ 3 Mo compressés. La porte d'âge est donc une page HTML (web/index.html), visible tout de suite ; l'application se télécharge derrière et ne s'ouvre qu'après le choix (web/flutter_bootstrap.js). Une personne déjà connectée ne la voit pas. Les textes de cette page sont dans web/index.html (fr, en, es, pt).

## Contrôle du site (27/12/2026)

| N° | Décision |
|---|---|
| D71 | Les limites basses contre les robots (connexion, inscription, signalement, achat) sont comptées dans la base : l'hébergeur lance plusieurs instances. 20 mots de passe faux par compte en 15 minutes au plus. |
| D72 | La politique de confidentialité a une seule source (`lib/features/legal/privacy_text.dart`) pour l'application et la page Web ; `dart run tool/privacy_page.dart` réécrit la page. Toute nouvelle donnée collectée doit y être ajoutée. |
| D73 | Le site s'annonce comme contenu pour adultes aux moteurs de recherche (`rating`). |
| D74 | « pseudo.tidous.com » et domaine personnel : créateur vérifié suivi par au moins 1000 personnes (abonnés gratuits ou payants). Le seuil vaut à l'obtention et au changement ; une baisse ensuite ne retire pas l'adresse. Une suspension, un profil privé ou la perte de la vérification la font cesser de répondre. |
| D75 | Un domaine personnel n'est relié qu'après une preuve DNS (TXT `_tidous.<domaine>`), puis une activation par l'administration, qui l'ajoute d'abord chez l'hébergeur. Aucun jeton d'hébergeur n'est donné à l'API. |
| D76 | « tidous.com » et les espaces « pseudo.tidous.com » sont un seul site : une seule connexion (cookies du domaine `tidous.com`), mêmes langue, icône et choix des cookies. La messagerie chiffrée s'ouvre à l'adresse principale, où reste sa clé. Sur le site publié, l'application appelle l'API par l'adresse même de la page. |
| D77 | Un navigateur ne partage pas une connexion entre deux domaines : le domaine personnel d'un créateur renvoie vers son espace sur tidous.com. |
| D78 | Depuis le 28/12/2026, le site Web est `apps/tidous_web` (Preact), de même apparence ; Flutter reste pour Android. Le site reprend de Flutter les traductions, les images et les pages simples. Sa porte d'âge fait partie du site, assez léger pour se passer de l'accueil en HTML séparé. |
| D79 | Une personne supprime son compte elle-même, avec son mot de passe, tout de suite. Nom, e-mail, date de naissance, publications, commentaires et messages sont effacés ; restent les achats, le registre, le journal d'audit, les pièces d'identité déjà vérifiées et les contenus signalés. Refusé à l'équipe, à un créateur à qui de l'argent est dû et tant qu'une commande payée n'est pas livrée. Durées de conservation à confirmer par un juriste. |
| D80 | Les conditions d'utilisation ont une seule source (`lib/features/legal/terms_text.dart`), comme la confidentialité. |
| D81 | Les sauvegardes de la base ne passent jamais par GitHub (dépôt public) : elles sont chiffrées et faites sur l'ordinateur du propriétaire. |

## Bunny (2026-12-28)

| # | Décision |
|---|---|
| D82 | Vidéos : envoi direct et reprenable (TUS) de l'appareil vers Bunny Stream ; le serveur ne reçoit que la demande et la confirmation. Liens de lecture signés et datés. Le webhook de Bunny n'est pas cru sur parole : le serveur redemande l'état à Bunny. |
| D83 | Photos, messages vocaux et pièces d'identité : zone Bunny Storage sans accès public, servie par le serveur. Une photo reçoit le logo et le pseudo sur le serveur. |
| D84 | Le filigrane Bunny porte le logo seul ; le pseudo des vidéos est affiché par le lecteur, sur l'image, au milieu à droite. |
| D85 | Connexion Google par jeton d'identité, sans secret. Un compte existant n'est relié qu'avec son mot de passe ; un nouveau choisit pseudo et date de naissance |
| D86 | Pas de filigrane Bunny (remplace D84) : le lecteur dessine le logo, petit, en haut à droite, et le pseudo à droite. Le fichier vidéo téléchargé ne les porte pas. |
| D87 | Formats : vidéo en 16:9 bord à bord sur téléphone ; vidéo verticale entière dans un cadre vertical ; l'écran Shorts ne remplit que si seuls les côtés de l'image sont rognés ; story au format du fichier. |
| D88 | Web : pas de masque sur téléphone quand la page perd la main (aucune capture détectable, fausses alertes) ; sur ordinateur, masque sans message ; le message sur les captures seulement à la touche Impr. écran. Seule l'application Android bloque les captures. |
| D89 | Photo de profil et bannière : créateurs vérifiés seulement, recadrées et sans métadonnées sur le serveur, visibles par tous si le profil est public. Un signalement retire les deux après décision de l'administration. |
| D90 | Reprise de lecture : la position est gardée avec l'historique du compte ; on ne reprend ni les 5 premières secondes ni les 5 dernières. |
| D91 | Publication programmée : 90 jours au plus, seulement avant la première mise en ligne. Les contrôles (pièce, mots surveillés) restent les mêmes ; la mise en ligne se fait à la première consultation après l'heure, et au plus tard par la tâche quotidienne. |
| D92 | Fichiers d'une publication supprimée par son auteur (ou avec son compte) : effacés 30 jours après. Gardés si la publication est signalée (signalement non écarté) ou retirée par l'administration. Les suppressions antérieures ne sont pas touchées. |
| D93 | Notifications coupées par famille (nouveautés, commentaires, J'aime, fans), filtrées à la lecture : rien n'est perdu si on les réactive. Paiements, commandes et modération arrivent toujours. |
| D94 | Bouton « Ajouter à une liste » retiré de la page de lecture (demande du propriétaire). Les listes existantes restent lisibles. |
| D95 | Page de profil façon réseau social : couverture, photo, compteurs (publications, fans, J’aime reçus, comptes suivis), date d'inscription, boutons, onglets et grille de vignettes. Les compteurs et le mois d'inscription sont visibles des autres comptes (politique de confidentialité mise à jour). L'onglet « En direct » de son propre profil, toujours vide, est retiré. |
| D96 | Listes de lecture retirées du site, de l'application et de l'API (demande du propriétaire). Les tables restent en base, vides en production au moment du retrait ; « Enregistrés » et « Historique » restent. |
| D97 | Aucune page de l'application Android ne renvoie vers le site ni n'ouvre un navigateur (connexion Google exceptée). Les pièces d'identité PDF s'affichent dans l'application, dessinées par Android (10 pages au plus), sans bibliothèque ajoutée. |
| D98 | Statistiques du créateur (7, 28 ou 90 jours, comparées à la période d'avant), calculées sur les tables existantes : une vue reste un compte qui ouvre une publication pour la première fois, les jours sont ceux de l'heure du créateur. Aucun détail sur qui a regardé. |
| D99 | Tendances dans « Explorer » : les publications publiques les plus vues des 7 derniers jours, hors stories ; les comptes bloqués n'y figurent pas. |
| D100 | Page « Aide » dans le site et dans l’application, lisible sans compte. Questions et réponses en quatre langues dans un seul fichier, `apps/tidous_flutter/assets/help.json`, chargé à l’ouverture de la page. Elle n’annonce pas comme disponibles les services pas encore activés (paiement, e-mails, directs). |
| D101 | Audit « effet IA » (site et application) : la charte de la maquette (fond, rose, logo, mise en page) est gardée ; les dégradés rose→violet et violets (bouton « + », menu, stories, lecteur, profil, offres, stickers, écran de chargement, images absentes) deviennent des aplats. Plus d’émojis ni de tirets longs dans les libellés du système (les stickers et le choix d’émojis de la messagerie restent, ils ont été demandés), plus de slogan sur l’écran de chargement. Les messages de publication ne promettent plus une validation qui n’a pas lieu (un créateur vérifié est publié dès la fin du traitement). Les phrases de démonstration inutilisées sont retirées des traductions. |
| D102 | « Nous contacter » dans le site et l'application : la seule voie vers l'équipe tant qu'aucun envoi d'e-mails n'existe. Ouvert sans compte (personne filmée, compte bloqué) avec une adresse où répondre ; un membre reçoit la réponse dans Tidous et par notification. Seuls les administrateurs lisent la boîte. 5 envois par heure et par adresse IP, 5 messages en attente par compte. Effacés avec le compte, et un an après avoir été classés. La réponse aux visiteurs se fait par e-mail, hors de Tidous. |
| D103 | Connexion Google dans l'application : fenêtre de comptes du téléphone (`google_sign_in`), jamais un navigateur. Le serveur et ses règles sont ceux du site (pseudo et date de naissance à la première visite, mot de passe pour relier un compte existant). Un compte sans mot de passe confirme avec Google pour changer son mot de passe ou se supprimer. |
| D104 | Notifications sur téléphone par Firebase Cloud Messaging, projet dédié à Tidous. Le serveur envoie après chaque action les avis que la base vient de créer (colonne `pushed_at`, pas de file à part), plus les messages et les appels. Un jeton de téléphone suit la session : déconnecté, plus rien ne part. Texte court, sans titre ni extrait. Jeton classique FCM gardé (déprécié par Google sans date d'arrêt) ; passage à l'identifiant d'installation à prévoir. Pas de notifications du navigateur pour le site. |
| D105 | Paiements par Pay'm (PlopPlop) : MonCash, NatCash et carte avec le seul identifiant marchand. Encaissement en gourdes. Accès ouvert uniquement sur la réponse de `paiement-verify` demandée par le serveur, montant comparé. Ni webhook ni page de retour, réglés pour tout le compte et partagés avec un autre site. Pas de renouvellement automatique (le fournisseur n'en a pas). Page de paiement dans l'application, sans navigateur. |
| D106 | Aucune confirmation manuelle du paiement : l'écran attend seul (silhouette qui tourne), interroge le serveur et referme l'onglet du fournisseur dès la confirmation. Le lien avec cet onglet est gardé pour pouvoir le refermer. |
| D107 | Offres Tidous saisies en dollars seulement ; le prix en gourdes suit le taux. L'administration affiche le prix actuel. L'accès offert se fait par pseudo (abonnement Tidous uniquement). |
| D108 | Actions sur l'argent (taux, commission, prix, offre, remboursement, versement, compte de paiement du créateur, prix d'appel, rôles) : connexion de moins de 10 minutes ou mot de passe redemandé (`POST /v1/auth/confirm`). |
| D109 | La base refuse d'effacer une commande, une transaction, un versement ou une ligne du journal (déclencheurs de la migration 0030). |
| D110 | Un paiement en trop (ancien prix d'une commande privée, publication payée deux fois) est marqué à rembourser et ne donne rien en double. Au plus 10 commandes en attente par heure et par acheteur ; la page de paiement expire après 1 h. |
| D111 | Versement à un créateur : le montant et le compte affichés sont renvoyés au serveur, qui refuse s'ils ont changé ; un compte modifié depuis moins de 7 jours est signalé. Le site n'exécute que ses propres scripts (CSP). |
| D112 | Seuls les paiements effectués s’affichent (achats et finances) : une demande non payée reste en base et continue d’être vérifiée, sans apparaître. Aucun retrait ni envoi d’argent depuis le site : les retraits se font sur la plateforme Pay’m (PlopPlop). |
| D113 | La liste de lecture d’une vidéo hébergée passe par le serveur (`GET /v1/streams/:guid/playlist.m3u8`, lien signé) : chaque définition reçoit un jeton limité à son dossier. Aucun lien remis à un spectateur n’ouvre les MP4 ni le fichier d’origine ; le MP4 n’est donné que par le téléchargement réservé aux abonnés. |
| D114 | Avant l’envoi d’une vidéo MP4 ou MOV, le site et l’application effacent sur l’appareil les descriptions du fichier (position GPS, modèle du téléphone), sans changer l’image ni le son. |
| D115 | Notifications du site par Web Push : la paire de clés est tirée de `JWT_SECRET` (rien à régler sur l’hébergeur) ; le serveur n’écrit qu’aux services de notification de Google, Mozilla, Apple et Microsoft ; le texte est chiffré pour le navigateur. |
| D116 | Le format suit le choix fait à la publication : « Vidéo » (lecteur 16:9, même si le fichier est vertical) ou « Reels » (cadre vertical, listé dans l’écran Reels). Une story garde le format du fichier. Colonne `videos.is_reel`, migration 0033 |
| D117 | Les reels se lisent comme un fil vertical : boutons à droite (j’aime, commentaires, enregistrer, partager, télécharger, signaler), icônes dessinées pour Tidous ; un reel ouvert ailleurs s’affiche dans ce fil. Le reel suivant est préparé avec `?peek=true` ; la vue compte à son passage à l’écran (`POST /v1/videos/:id/view`) |
| D118 | Un seul fil, à la manière d’un fil vertical en plein écran : toutes les publications (vidéos et photos) à l’accueil, onglets « Nouveautés » et « Abonnements » (créateurs suivis ou abonnés, `?following=true`), sans choix « Vidéo ou Reels » ni limite de 90 secondes (les stories restent à 2 minutes). Remplace D116 ; la colonne `videos.is_reel` reste, inutilisée. Téléphone debout, la vidéo remplit l’écran ; couché, elle est entière ; une photo n’est pas rognée. Barre du bas : Accueil, Explorer, publier, Messages (avec les notifications par catégorie), Profil. La forme d’un message vocal est mesurée sur l’appareil et voyage dans le contenu chiffré ; le serveur ne la voit pas |
