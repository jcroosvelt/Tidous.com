# Plan de test

## Aujourd'hui

| Quoi | Commande | Où |
|---|---|---|
| Serveur (base réelle, **vidée** à chaque fois) | `cd services/api && TEST_DATABASE_URL=… npm test` | CI |
| Site | `cd apps/tidous_web && npm run typecheck && npm test && npm run build` | CI |
| Application | `cd apps/tidous_flutter && flutter analyze && flutter test` | CI |
| Site en ligne | GitHub Actions « Surveillance du site » | toutes les 30 minutes |

Les parcours dans un navigateur et le contrôle d'accessibilité sont faits à la main pendant le développement. Pas d'essai sur un vrai téléphone ni d'essai de charge.

## Stratégie

| Niveau | Outil proposé | Couvre |
|---|---|---|
| Unitaire API | Vitest | accès, commissions, statuts, expirations, transitions |
| Intégration API/DB | Vitest + vrai PostgreSQL | migrations, contraintes, webhooks rejoués, upload, droits de lecture |
| Sécurité | tests dédiés, scan de secrets | IDOR, blocage, contenus privés, rôles, upload malveillant, rate limit |
| Flutter | flutter_test, integration_test | parcours utilisateur |
| Bout en bout | API + Web | A publie, B regarde, C achète, le créateur voit son ledger, un admin modère |

Sortie de phase : build, lint et typecheck réussis, tests concernés verts, migrations appliquées en test, documentation à jour, aucun bug bloquant.

## Sécurité et formulaires

- `services/api/test/forms.test.ts` : toutes les routes reçoivent des réponses vides, géantes ou du mauvais type ; aucune ne doit répondre par une erreur du serveur.
- `services/api/test/isolation.test.ts` : un compte essaie de lire, modifier et supprimer les données des autres ; liste exacte des routes ouvertes sans compte ; limites contre les robots et en-têtes de sécurité. Toute nouvelle route publique doit être ajoutée à la liste.
