/// Adresse de l'API, fixée à la compilation : `--dart-define=API_URL=https://…`
const apiUrl = String.fromEnvironment('API_URL', defaultValue: 'http://localhost:3000');
