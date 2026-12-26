# Reprise de session

- Fait : socle de l'API et de l'application Flutter (Phase 1), 16 tests API et 4 tests Flutter réussis, parcours Web vérifié dans Chromium.
- APK arm64 et armv7 compilés le 2026-12-26 (non déposés dans releases/ : pas d'API déployée ni de clé de signature). Jamais essayés sur un appareil.
- Commandes : voir DEPLOYMENT.md. Flutter 3.50.4 (/opt/flutter) et SDK Android (/opt/android) sont à réinstaller dans une nouvelle session.
- Session cloud : si Gradle échoue sur Maven Central, placer le miroir https://maven-central.storage-download.googleapis.com/maven2/ avant le portail Gradle (script dans /root/.gradle/init.d/).
- Écrans de la maquette codés (contenu DÉMO) ; base Neon « tidous » créée et migrée. La maquette (image) n'est pas versionnée.
- Prochaine action : Phase 2 côté code (modèle et API des vidéos, envoi avec contrôle des personnes filmées), avec captures.
- Le cahier des charges (PDF « Master Prompt V2 ») n'est pas versionné, le dépôt étant public : le rejoindre à une nouvelle session.
