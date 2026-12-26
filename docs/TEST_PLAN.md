# Plan de test

Aucun test n'existe encore.

| Niveau | Outil proposé | Couvre |
|---|---|---|
| Unitaire API | Vitest | accès, commissions, statuts, expirations, transitions |
| Intégration API/DB | Vitest + vrai PostgreSQL | migrations, contraintes, webhooks rejoués, upload, droits de lecture |
| Sécurité | tests dédiés, scan de secrets | IDOR, blocage, contenus privés, rôles, upload malveillant, rate limit |
| Flutter | flutter_test, integration_test | parcours utilisateur |
| Bout en bout | API + Web | A publie, B regarde, C achète, le créateur voit son ledger, un admin modère |

Sortie de phase : build, lint et typecheck réussis, tests concernés verts, migrations appliquées en test, documentation à jour, aucun bug bloquant.
