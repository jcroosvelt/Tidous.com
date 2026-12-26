/// Adresse de l'API, fixée à la compilation : `--dart-define=API_URL=https://…`
const apiUrl = String.fromEnvironment('API_URL', defaultValue: 'http://localhost:3000');

/// Adresse directe de l'API pour le temps réel, quand le reste passe par l'adresse du site.
const realtimeUrl = String.fromEnvironment('REALTIME_URL', defaultValue: apiUrl);
