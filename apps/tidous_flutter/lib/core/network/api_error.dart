import '../../core/i18n/i18n.dart';

import 'package:dio/dio.dart';

/// Message lisible à partir d'une erreur `application/problem+json` de l'API.
String errorMessage(Object error) {
  if (error is DioException) {
    final data = error.response?.data;
    if (data is Map && data['code'] == 'rate_limited') return tr('Trop d’essais. Réessayez dans une minute.');
    if (data is Map && data['detail'] is String) return tr(data['detail'] as String);
    if (error.response == null) return tr('Serveur injoignable. Vérifiez votre connexion.');
  }
  return tr('Une erreur est survenue.');
}

/// Nouvel essai seulement si le serveur est injoignable ou en panne : un refus (401, 404, 429…) ne changera pas
/// en insistant, et insister ralentit le téléphone.
Duration? apiRetry(int count, Object error) {
  if (error is! DioException || (error.response?.statusCode ?? 500) < 500 || count >= 3) return null;
  return Duration(seconds: 1 << count);
}
