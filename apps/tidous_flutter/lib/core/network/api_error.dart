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
