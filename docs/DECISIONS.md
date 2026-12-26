# Décisions

## Bloquantes — à trancher par le propriétaire du projet

| Id | Question | Ce qu'elle détermine |
|---|---|---|
| D1 | La plateforme accepte-t-elle des contenus adultes (18+) ? | Paiement, hébergement vidéo, stockage, e-mail, stores, obligations légales |
| D2 | Pays de la société, pays du public, devises ? | Fournisseur de paiement, reversements, taxes, région d'hébergement |
| D3 | Budget mensuel de départ ? | Offres gratuites ou payantes, taille du serveur |
| D4 | Domaine e-mail et fournisseur d'envoi ? | Vérification d'adresse, réinitialisation de mot de passe |
| D5 | Validation des choix techniques ci-dessous | Démarrage de la Phase 1 |

## Proposées (non validées)

| Sujet | Proposition | Pourquoi | Alternative | Limite / risque |
|---|---|---|---|---|
| API | NestJS (adaptateur Fastify), TypeScript | Modules, injection, gardes et OpenAPI conviennent à un monolithe modulaire d'une trentaine de domaines | Fastify seul : plus léger, plus de conventions à écrire | Code plus verbeux |
| Accès SQL | Migrations SQL écrites à la main, requêtes typées avec Kysely | Contraintes et index maîtrisés, SQL lisible | Prisma ou Drizzle | Types à synchroniser avec le schéma |
| Base | Neon PostgreSQL, projet dédié | Demandé ; branches de test | PostgreSQL auto-hébergé | Mise en veille (démarrage à froid), 1 Go sur l'offre gratuite |
| Auth | Intégrée à l'API : argon2id, jeton d'accès court, refresh rotatif haché | Correspond aux tables `users` et `sessions` | Service d'auth géré | La sécurité est à notre charge |
| Files et cache | Redis + BullMQ | Reprises et états des jobs | File dans PostgreSQL | Un service de plus à exploiter |
| Flutter | Riverpod, go_router, dio | Peu de code répétitif, testable | Bloc | — |
| Plateformes | Android et Web ; iOS plus tard | Demandé par le cahier des charges | — | Compatibilité Web des plugins (upload, RTC, lecteur) à vérifier un par un |
| Vidéo | Interface `VideoProvider` : ffmpeg local en développement (vrai transcodage HLS), Bunny Stream en production | Coût bas | Cloudflare Stream, Mux | Voir INTEGRATIONS.md |
| Appels | LiveKit | Open source, auto-hébergeable, SDK Flutter | Agora, WebRTC direct + coturn | Coût au participant-minute |
| Paiement | Interface `PaymentProvider` avec bac à sable ; fournisseur réel après D1 et D2 | Aucun fournisseur supposé disponible | — | Peut retarder la Phase 3 |
