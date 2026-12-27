import 'package:flutter/foundation.dart';

/// Adresse de l'API, fixée à la compilation : `--dart-define=API_URL=https://…`
const _configured = String.fromEnvironment('API_URL', defaultValue: 'http://localhost:3000');

/// Sur le site publié, l'API est relayée par l'adresse même de la page : « pseudo.tidous.com » compris.
String get apiUrl => kIsWeb && _configured.startsWith('https://') ? Uri.base.origin : _configured;

/// Adresse directe de l'API pour le temps réel, quand le reste passe par l'adresse du site.
const realtimeUrl = String.fromEnvironment('REALTIME_URL', defaultValue: _configured);
