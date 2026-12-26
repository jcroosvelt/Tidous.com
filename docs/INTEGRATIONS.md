# Intégrations

Aucune n'est configurée. Tarifs et conditions relevés le 2026-12-26 par recherche web, à reconfirmer sur les sites officiels avant tout engagement.

## Effet de D1 (contenus adultes)

| Service | Sans contenu adulte | Avec contenu adulte |
|---|---|---|
| Paiement | Selon le pays | **Stripe l'interdit** ([FAQ](https://support.stripe.com/questions/prohibited-and-restricted-businesses-list-faqs)) ; processeur spécialisé (CCBill, Segpay, Verotel…), conditions non vérifiées |
| Vidéo | Bunny, Cloudflare Stream ou Mux | Bunny l'accepte si légal ([FAQ](https://bunny.net/faq/), page ancienne) ; Cloudflare et Mux : sources contradictoires ou absentes. Obtenir une confirmation écrite |
| Stores | Règles de facturation des achats numériques à vérifier | En plus : Google Play et App Store refusent le contenu sexuellement explicite ; distribution Web ou APK direct |
| Légal | CGU, modération, droits d'auteur | En plus : vérification d'âge, identité et consentement des personnes filmées, détection de contenus pédocriminels, retrait des contenus non consentis, avis d'un juriste |

## Paiement et pays (D2)

Si la société est en Haïti : Stripe ne figure pas parmi les pays pris en charge ([liste officielle](https://stripe.com/global), à confirmer) ; MonCash (Digicel Business) est une piste, avec une documentation publique mince et des abonnements récurrents à vérifier.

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
