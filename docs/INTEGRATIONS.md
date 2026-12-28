# Intégrations

Aucune n'est configurée en production. Tarifs et conditions relevés le 2026-12-26 par recherche web, à reconfirmer sur les sites officiels avant tout engagement.

## Choix et état

| Service | Choix | État | Réserve |
|---|---|---|---|
| Vidéo à la demande, stockage | Bunny Stream et Storage | BLOCKED : compte et clés (code prêt, essayé seulement contre un faux Bunny) | [FAQ](https://bunny.net/faq/) : contenu adulte légal accepté (page ancienne, à confirmer par écrit) |
| Appels vidéo et directs | LiveKit (Cloud ou serveur propre) | Code essayé avec un serveur LiveKit 1.14 local ; BLOCKED en production : projet ou serveur et clés | La politique de LiveKit Cloud sur le contenu adulte n'est pas vérifiée. Repli : serveur auto-hébergé chez un hébergeur acceptant ce contenu |
| Paiement 1 | MonCash (Digicel) | BLOCKED : compte marchand | Accord sur les contenus adultes et paiements récurrents à vérifier |
| Paiement 2 | NatCash (Natcom) | BLOCKED : compte marchand | API non étudiée ; mêmes vérifications |
| Paiement 3 | Carte bancaire | BLOCKED : processeur | [Stripe exclut le contenu adulte](https://support.stripe.com/questions/prohibited-and-restricted-businesses-list-faqs) ; processeur spécialisé (CCBill, Segpay, Verotel…), non vérifié |
| E-mail | à choisir | BLOCKED : domaine | |
| Pays par IP | base locale [ip-location-db](https://github.com/sapics/ip-location-db) | actif | Un VPN change le pays détecté ; la base se met à jour avec le paquet |
| Distribution | Web et APK direct | | Google Play et App Store refusent le contenu sexuellement explicite |

Avant tout lancement : avis d'un juriste, détection des contenus pédocriminels, procédure de retrait des contenus non consentis.

## Coûts indicatifs

| Service | Tarif relevé | Source |
|---|---|---|
| Neon | Gratuit : 100 CU-h et 1 Go par projet. Payant : 0,106 $/CU-h, 0,35 $/Go-mois | [neon.com/pricing](https://neon.com/pricing) |
| Bunny Stream | Stockage dès 0,01 $/Go-mois ; diffusion dès 0,005 à 0,01 $/Go (Europe, Amérique du Nord), plus cher ailleurs ; minimum 1 $/mois | [bunny.net](https://bunny.net/pricing/stream/) |
| Cloudflare Stream | 5 $ / 1 000 min stockées, 1 $ / 1 000 min vues | [docs](https://developers.cloudflare.com/stream/pricing) |
| LiveKit Cloud | Gratuit : 5 000 participant-minutes/mois ; offre suivante 50 $/mois | [livekit.com](https://livekit.com/pricing) |
| API, workers, Redis, e-mail, TURN, SMS | Non chiffrés ; dépendent de D2 et D3 | — |

Ordre de grandeur, 100 000 minutes vues et 1 000 stockées par mois : environ 105 $ chez Cloudflare Stream ; environ 25 à 40 $ chez Bunny (hypothèse : 1,5 Go par heure vue, tarif Europe/Amérique du Nord).

## Risques

- Bunny : le live de courts événements demanderait un accord écrit selon une [ancienne page](https://bunny.net/acceptable-use-old/) ; à clarifier avant la Phase 5.
- L'hébergement de l'API doit permettre des processus persistants (WebSocket, ffmpeg) ; un serveur ou conteneur est préférable à des fonctions à durée limitée.
- SMS : reporté ; l'e-mail suffit pour la Phase 1.

## LiveKit

Variables de l'API (jamais dans l'application ni dans le dépôt) : `LIVEKIT_URL` (`wss://…` en production), `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `COMMUNICATION_MODULES=video,live`. Sans elles, l'application affiche « pas encore disponible ».

Routes sous `/v1/communication` : `config`, `calls` (offre, prix, vente par l'administrateur, sonnerie, réponse, fin, historique), `live` (liste, lancement, entrée, messages, exclusion, signalement, fin).

Essai local : compiler le serveur depuis le module Go `github.com/livekit/livekit`, le lancer avec `--dev --bind 127.0.0.1` (clés `devkey` / `secret`, réservées à cette machine).

Limites : un serveur LiveKit seul ne révoque pas les jetons ; un spectateur exclu qui revient avec un ancien jeton est ressorti au prochain contrôle (toutes les 5 s tant que l'application du créateur est ouverte). Sans notification « push », un appel ne sonne que si l'application est ouverte. Selon les réseaux mobiles, un serveur propre demandera TURN.

## Paiements

Contrat `PaymentProvider` (`services/api/src/integrations/payments`). Un seul fournisseur existe : le test. MonCash, NatCash et carte : BLOCKED, comptes marchands requis ; leur confirmation passera par `POST /v1/payments/webhooks/{fournisseur}`.

Test : `PAYMENT_SANDBOX_SECRET` (32 caractères minimum, hors production). En-tête `x-tidous-signature: t=<secondes>,v1=<HMAC-SHA256 de « t. » + corps>`, valable 5 minutes ; chaque événement traité une fois ; montant et devise vérifiés.
