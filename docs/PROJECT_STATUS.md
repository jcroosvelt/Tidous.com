# État du projet

Dernière mise à jour : 2026-12-26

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

| Phase | Module | Statut | Dépend de |
|---|---|---|---|
| 0 | Audit, plan, documents | IN_PROGRESS | validation des décisions |
| 1 | Socle API, migrations, auth, profils, permissions | NOT_STARTED | D1 à D5 |
| 1 | App Flutter : shell, thème, routage, auth | NOT_STARTED | D5 |
| 2 | Upload, pipeline, catalogue, lecteur, studio, admin contenu | NOT_STARTED | D1 |
| 3 | Paiements, abonnements, ledger, remboursements | NOT_STARTED | D1, D2 |
| 4 | Shorts, stories, follow, notifications, chat | NOT_STARTED | Phase 2 |
| 5 | Live et appels | NOT_STARTED | D1, fournisseur live |
| 6 | Production | NOT_STARTED | toutes |

Le code des décisions (D1…) renvoie à [DECISIONS.md](DECISIONS.md).

## Tâches priorisées (Phase 1)

1. Espace de travail (`apps/`, `services/api/`, `packages/`), lint, CI vide qui passe.
2. API : configuration validée, `/health`, logs structurés, format d'erreur, OpenAPI.
3. Migrations identité et sécurité, testées sur base vide (montée et retour arrière).
4. Auth : register, login, refresh avec rotation, logout, sessions, rate limit.
5. Vérification e-mail et réinitialisation (transport e-mail réel : dépend de D4).
6. Profils, rôles, blocage, audit logs, tests d'accès croisés.
7. Flutter : thème Tidous, routage avec gardes, client API.
8. Flutter : inscription, connexion, profil, reliés à l'API, avec tests.
