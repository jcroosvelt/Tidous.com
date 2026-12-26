# Architecture (proposée, à valider : voir DECISIONS.md)

```mermaid
flowchart LR
  F[Flutter Android / Web] -->|HTTPS REST /v1| A[API NestJS]
  F <-->|WebSocket| A
  A --> P[(Neon PostgreSQL)]
  A --> R[(Redis / BullMQ)]
  R --> W[Workers]
  W --> P
  F -->|URL signée| S[(Stockage objet)]
  W --> S
  W --> V[Fournisseur vidéo]
  F -->|HLS signé| V
  A --> Pay[Fournisseur de paiement]
  Pay -->|webhook signé| A
  A --> L[RTC]
  F <-->|média| L
```

## Règles

- Flutter ne parle jamais à Neon. Aucun secret dans le client.
- Monolithe modulaire : un module n'accède pas aux tables d'un autre, il appelle son service.
- API et workers : même code, deux processus.
- REST versionné `/v1`, OpenAPI généré, DTO validés, pagination par curseur, erreurs `application/problem+json`, `Idempotency-Key` sur les créations sensibles.
- Accès à un contenu décidé côté serveur à chaque lecture (statut, visibilité, blocage, âge, droit d'achat), puis URL ou jeton de courte durée.
- Environnements `local`, `staging`, `production` séparés (base, clés, stockage).

## Structure du dépôt

Celle du cahier des charges (`apps/tidous_flutter`, `services/api`, `packages`, `docs`, `scripts`, `.github/workflows`), à la racine de ce dépôt. Les dossiers sont créés quand leur premier code arrive, pas vides.

## Matrice des permissions (première version)

| Action | Visiteur | Membre | Créateur (sien) | Modérateur | Admin |
|---|---|---|---|---|---|
| Voir un contenu public autorisé à son âge | oui | oui | oui | oui | oui |
| Commenter, réagir, suivre | non | oui | oui | oui | oui |
| Publier, modifier, supprimer un contenu | non | non | oui | retirer seulement | retirer seulement |
| Voir un contenu payant | non | si droit | oui | dossier de modération, journalisé | idem |
| Voir ledger et reversements | non | non | oui | non | oui |
| Traiter les signalements | non | non | non | oui | oui |
| Gérer rôles, plans, réglages | non | non | non | non | oui |

Un utilisateur bloqué ne voit ni ne contacte la personne qui l'a bloqué. Le contenu payant d'un autre créateur reste inaccessible sans droit.
