# Base de données

Aucune migration écrite à ce stade. Périmètre : les tables de la section 4 du cahier des charges, livrées phase par phase.

## Conventions

UUID, `timestamptz` en UTC, montants `bigint` en unités mineures avec devise ISO 4217, `CHECK` sur les statuts, FK avec règle `ON DELETE` explicite, `deleted_at` pour contenus et comptes audités, JSONB réservé aux métadonnées. Développement avec données fictives uniquement.

## Relations principales

```mermaid
erDiagram
  users ||--|| user_profiles : a
  users ||--o{ sessions : ouvre
  users ||--o| creator_accounts : devient
  creator_accounts ||--o{ videos : publie
  media_assets ||--o| videos : porte
  videos ||--o{ video_variants : transcodee
  users ||--o{ video_entitlements : detient
  orders ||--o{ payment_transactions : regle
  orders ||--o{ creator_ledger_entries : genere
  creator_plans ||--o{ user_subscriptions : souscrit
```

## Corrections proposées au modèle initial

1. `comments` : exactement une cible (`CHECK num_nonnulls(video_id, story_id) = 1`). Retirer `live_session_id`, déjà couvert par `live_chat_messages`.
2. `user_subscriptions` : exactement un de `creator_plan_id` / `platform_plan_id`.
3. `payment_webhook_events` : unicité sur `(provider, event_id)` et non sur `event_id` seul.
4. `video_reactions` : une réaction par utilisateur et vidéo, `unique(user_id, video_id)`.
5. `creator_ledger_entries` : interdire `UPDATE` et `DELETE` par déclencheur ; le changement de statut devient une nouvelle écriture.
6. Tables manquantes : jetons à usage unique (vérification e-mail, réinitialisation), clés d'idempotence, sessions d'upload, consentements datés (CGU, âge), ledger de la plateforme.
7. « À regarder plus tard » : playlist système, sans table dédiée.
8. `orders` : ajouter `discount_minor` pour les coupons.
9. E-mail et nom d'utilisateur : unicité insensible à la casse.

## Conservation (à valider juridiquement)

Sessions expirées : 30 jours. Événements bruts de paiement : durée légale comptable. Vues : agrégées par jour, détail purgé après 90 jours. Compte supprimé : effacement immédiat par la personne (D79) ; les copies de sauvegarde disparaissent ensuite.

## 0012 : paiement des créateurs

`entitlements.amount_usd` (centimes) et `commission_bps` marquent une vente. `creator_payouts` garde un paiement par créateur et par période (montants, moyen, numéro de transaction, administrateur).

## 0013 : compte de paiement du créateur

`creator_payout_accounts` (moyen, titulaire, numéro, précision) ; lisible par son propriétaire et l'administrateur seulement. `creator_payouts.destination` garde le compte crédité.

## 0015 : historique et listes de lecture

`watch_history` (dernier visionnage par compte et publication), `playlists` et `playlist_items` (ces deux-là inutilisées depuis le retrait des listes, D96 ; gardées). Les publications retirées, privées ou d'un compte bloqué n'apparaissent pas dans les listes ni dans l'historique.

## 0016 : appels vidéo payants et directs

`communication_sessions` (appel ou direct, statut, accès), `live_bans`, `live_reports`. Aucun son, image ni jeton. `creator_accounts.call_price_htg` et `call_price_usd` ; un droit `entitlements.kind = 'call'` vaut un appel, consommé à `used_at`.

## 0017 : paiements

`orders`, `payment_transactions`, `payment_webhook_events` (le corps reçu n'est pas conservé), `creator_ledger_entries` (modification et effacement refusés par la base). Les paiements aux créateurs (0012) se calculent désormais sur le registre.

## 0018 : renouvellements

`subscriptions` (échéance, prix accepté, essais), `orders.subscription_id`, notifications `renewed` et `renewal_failed`.

## 0019 : durée des appels

`creator_accounts.call_minutes`, `orders.minutes`, `entitlements.minutes`.

## 0020 : commandes privées

`custom_requests`, `videos.request_id` (toujours privé), `orders.request_id`, `creator_accounts.accepts_requests`.

## 0021 : lot social

`message_reports` ; déclencheurs `messages_announce` et `notifications_announce` (canal `tidous_events`, sans contenu). La suspension utilise `users.status`.

## 0022 : limites contre les robots

`rate_limits` : compteurs à durée limitée (clé sans adresse ni e-mail lisibles), vidés chaque jour par la tâche planifiée.

## 0023 : adresses des créateurs

`creator_addresses` : une ligne par créateur (nom « pseudo.tidous.com », domaine personnel, jeton de preuve, état `none` → `pending` → `verified` → `active`). Seul un domaine prouvé est réservé.

## 0025 : photos, reprise de lecture, programmation

`user_profiles.avatar_key` et `banner_key` (fichiers effacés avec le compte), `watch_history.position_s`, `videos.publish_at` (nulle : dès que possible) et `picture_reports` (un signalement ouvert par compte signalé et par auteur).

## 0026 : effacement différé, notifications coupées

`videos.purge_at` (posée à la suppression par l'auteur ou avec son compte, nulle pour un retrait par l'administration ; effacée une fois les fichiers supprimés) et `user_profiles.muted_notifications` (familles coupées).

## 0027 : messages à l'équipe

`support_messages` : sujet, texte, réponse, date de classement ; `user_id` pour un membre, sinon `email`. Effacés avec le compte, et un an après le classement (tâche quotidienne). Nouveau type de notification `support_reply`.

## 0028 : notifications sur le téléphone

`push_tokens` : jeton, compte, session, langue, affichage discret ; effacés avec la session ou le compte. `notifications.pushed_at` : avis déjà envoyé.

## 0029 : paiement sur la page du fournisseur

`orders.method` (moncash, natcash, card), `payment_url`, `checked_at` (dernière question posée au fournisseur).

## 0030 : protections de l'argent

`sessions.confirmed_at` (mot de passe redonné). Déclencheurs : pas d'effacement dans `orders`, `payment_transactions` ; `creator_payouts` et `audit_logs` ni modifiés ni effacés.

## 0031 : notifications du site

`web_push_subscriptions` : adresse de notification du navigateur, ses clés, compte, session, langue ; effacés avec la session ou le compte. Migration à appliquer à la base Neon avant la mise en ligne du serveur.

## 0032 : rappel de fin d’abonnement et alerte d’erreur

Types de notification `expiring` et `server_error` (envoyé aux administrateurs, au plus une fois par heure). Migration à appliquer à la base Neon avant la mise en ligne du serveur.
