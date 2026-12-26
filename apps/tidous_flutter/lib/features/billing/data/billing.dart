import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_client.dart';
import '../../auth/presentation/session_provider.dart';

/// Les montants circulent en centimes, une valeur par devise.
String money(int? htg, int? usd, String currency) {
  final cents = currency == 'HTG' ? htg : usd;
  if (cents == null) return '—';
  final units = cents % 100 == 0 ? '${cents ~/ 100}' : (cents / 100).toStringAsFixed(2).replaceAll('.', ',');
  return currency == 'HTG' ? '$units HTG' : '$units \$ US';
}

/// « 2,50 » devient 250 ; null si la saisie n'est pas un montant positif.
int? parsePrice(String input) {
  final match = RegExp(r'^(\d{1,7})([.,](\d{1,2}))?$').firstMatch(input.trim().replaceAll(' ', ''));
  if (match == null) return null;
  final cents = int.parse(match[1]!) * 100 + int.parse((match[3] ?? '').padRight(2, '0'));
  return cents > 0 ? cents : null;
}

class Plan {
  Plan.fromJson(Map<String, dynamic> j) : code = j['code'] as String, htg = j['priceHtg'] as int?, usd = j['priceUsd'] as int?;
  final String code;
  final int? htg, usd;
  String get label => code == 'annual' ? 'Annuel' : 'Mensuel';
}

typedef Plans = ({List<Plan> items, DateTime? activeUntil});

class BillingRepository {
  BillingRepository(this.api);
  final ApiClient api;

  Future<Plans> plans() async {
    final data = (await api.dio.get<Map<String, dynamic>>('/v1/plans')).data!;
    final until = data['activeUntil'] as String?;
    return (items: [for (final p in data['items'] as List) Plan.fromJson(p as Map<String, dynamic>)], activeUntil: until == null ? null : DateTime.parse(until).toLocal());
  }

  Future<({int? htg, int? usd})> creatorPrices() async {
    final data = (await api.dio.get<Map<String, dynamic>>('/v1/creator/prices')).data!;
    return (htg: data['priceHtg'] as int?, usd: data['priceUsd'] as int?);
  }

  Future<void> setCreatorPrices(int? htg, int? usd) => api.dio.put<void>('/v1/creator/prices', data: {'priceHtg': htg, 'priceUsd': usd});
  Future<void> setPlanPrices(String code, int htg, int usd) => api.dio.put<void>('/v1/admin/plans/$code', data: {'priceHtg': htg, 'priceUsd': usd});
  Future<void> grant(String username, String plan) => api.dio.post<void>('/v1/admin/subscriptions', data: {'username': username, 'plan': plan});
}

final billingRepositoryProvider = Provider((ref) => BillingRepository(ref.watch(apiClientProvider)));
final plansProvider = FutureProvider.autoDispose((ref) {
  ref.watch(sessionProvider);
  return ref.watch(billingRepositoryProvider).plans();
});
final creatorPricesProvider = FutureProvider.autoDispose((ref) {
  ref.watch(sessionProvider);
  return ref.watch(billingRepositoryProvider).creatorPrices();
});
