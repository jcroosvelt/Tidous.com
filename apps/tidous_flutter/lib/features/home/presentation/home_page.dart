import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_client.dart';

/// Devise décidée par le serveur d'après le pays de connexion.
final currencyProvider = FutureProvider<String>((ref) async {
  final res = await ref.watch(apiClientProvider).dio.get<Map<String, dynamic>>('/v1/context');
  return res.data!['currency'] as String;
});
