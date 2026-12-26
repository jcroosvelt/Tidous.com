# Déploiement

Rien n'est déployé.

| Environnement | Base | Services externes |
|---|---|---|
| local | PostgreSQL 16 et Redis locaux | bacs à sable, ffmpeg |
| staging | branche Neon dédiée | comptes de test |
| production | branche Neon principale protégée | comptes réels |

Secrets : variables d'environnement côté serveur, jamais dans Git. `.env.example` et la commande de démarrage unique arriveront avec l'API (Phase 1). Hébergeur de l'API : à choisir après D2 et D3, de préférence près de la région Neon.
