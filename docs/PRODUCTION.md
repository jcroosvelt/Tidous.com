# Mise en production

Dernière mise à jour : 2026-12-28

Le site et le serveur sont en ligne pour des essais. **Tidous n'est pas prêt à recevoir le public** tant que les cases de la première liste ne sont pas cochées.

## Avant l'ouverture : ce que seul le propriétaire peut faire

- [ ] Passer Vercel au plan Pro (le plan Hobby interdit l'usage commercial).
- [ ] Obtenir par écrit, de chaque fournisseur (Vercel, Neon, vidéo, directs, paiement, e-mail), qu'un service pour adultes avec vérification d'âge est accepté.
- [ ] Faire relire les conditions d'utilisation et la politique de confidentialité par un juriste : remboursements, droit applicable, durée de conservation des pièces d'identité, retrait d'un contenu illégal, protection des mineurs.
- [ ] Lire chaque jour « Messages reçus » (administration). Pour répondre aux personnes sans compte, prévoir une adresse publique (pas une adresse personnelle).
- [ ] Acheter `tidous.com` (voir DEPLOYMENT.md, « Adresses des créateurs »).
- [ ] Ouvrir les comptes : Bunny (envoi des vidéos et photos), un service d'e-mail. Le compte Pay'm (MonCash, NatCash, carte) existe déjà : poser `PLOPPLOP_CLIENT_ID`.
- [ ] Essayer un direct et un appel vidéo réels (LiveKit activé le 29/12/2026) et demander à LiveKit son accord écrit pour le contenu adulte.
- [ ] Garder la clé de signature de l'APK (créée le 29/12/2026) en deux endroits sûrs. Les trois secrets GitHub sont posés et vérifiés.
- [ ] Sauvegarder la base chaque jour (ci-dessous) : Neon gratuit ne permet de revenir en arrière que de 6 heures.

## Le jour de l'ouverture

- [ ] `APP_ENV=production` dans `tidous-api` (refuse le paiement de test et exige `wss://` pour LiveKit).
- [ ] Vérifier qu'aucun compte d'essai ne reste dans la base.
- [ ] Tâche quotidienne (`/v1/cron/daily`) passée à toutes les 10 minutes.
- [ ] Pare-feu Vercel : limiter les requêtes par adresse.
- [ ] Parcours réel sur un téléphone Android, un iPhone et un ordinateur : inscription, publication, achat, abonnement, message, direct, suppression du compte.
- [ ] Un premier paiement réel de chaque moyen, puis son remboursement.

## En place

| Sujet | Ce qui existe | Limite |
|---|---|---|
| Contrôles automatiques | GitHub Actions « CI » : serveur, site et application à chaque envoi ; alerte sur les dépendances à faille grave | — |
| Surveillance | « Surveillance du site », toutes les 30 minutes : serveur et base, site, relais, pages légales. GitHub prévient par e-mail en cas d'échec (Réglages GitHub → Notifications → Actions) | GitHub peut retarder les passages ; la protection anti-robots de Vercel peut empêcher une vérification (avertissement, pas d'échec) ; arrêt après 60 jours sans activité sur le dépôt |
| Erreurs du serveur | Journal « Runtime Logs » du projet `tidous-api` | pas d'alerte sur une erreur isolée |
| Sauvegarde | `scripts/backup.sh` (chiffrée) et `scripts/restore.sh` (base vide seulement), essayés le 28/12/2026 sur une base locale | à lancer soi-même ; la base Neon n'a pas été sauvegardée par ce moyen ; les fichiers envoyés (vidéos, pièces) n'y sont pas |
| Sécurité | tests d'isolation, de formulaires et de robots ; en-têtes ; contrôle en 12 points | aucun audit par un tiers |
| Accessibilité | contrôle automatique (axe-core) des écrans du site, sans règle en défaut le 28/12/2026 | pas essayé avec un lecteur d'écran |
| Comptes | changement de mot de passe et suppression du compte par la personne | mot de passe oublié : attend le service d'e-mail |

## Sauvegarder et restaurer

Sur un ordinateur de confiance, avec `pg_dump` 17 ou plus récent et `gpg`. L'adresse de la base se copie dans Neon (« Connection string », sans « Connection pooling ») ; ne l'écrivez dans aucun fichier du dépôt.

```sh
DATABASE_URL='postgres://…' scripts/backup.sh                      # demande une phrase secrète
TARGET_DATABASE_URL='postgres://…base_vide' scripts/restore.sh ~/sauvegardes-tidous/<fichier>
```

Sans la phrase secrète, la sauvegarde est perdue. Gardez au moins une copie hors de l'ordinateur et essayez une restauration chaque mois. Une restauration fait réapparaître les comptes supprimés depuis la sauvegarde : il faut les supprimer de nouveau.

## En cas de panne

1. Regarder `/health` du serveur et les « Runtime Logs ».
2. Panne après une publication : « Instant Rollback » dans Vercel sur le projet concerné. La base ne revient pas en arrière : vérifier d'abord que l'ancienne version fonctionne avec ses tables actuelles.
3. Données abîmées depuis moins de 6 heures : Neon → « Restore » crée l'état à l'heure choisie ; sinon la dernière sauvegarde.
