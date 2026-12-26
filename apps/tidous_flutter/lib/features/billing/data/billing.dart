import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_client.dart';
import '../../auth/presentation/session_provider.dart';

/// Les montants circulent en centimes, une valeur par devise. En Haïti ([currency] vaut HTG) on montre
/// les deux prix ; ailleurs, le prix en dollars seulement.
String money(int? htg, int? usd, String currency) {
  String units(int cents) => cents % 100 == 0 ? '${cents ~/ 100}' : (cents / 100).toStringAsFixed(2).replaceAll('.', ',');
  final dollars = usd == null ? null : '${units(usd)} \$ US';
  if (currency != 'HTG') return dollars ?? '—';
  final gourdes = htg == null ? null : '${units(htg)} HTG';
  return [?gourdes, ?dollars].isEmpty ? '—' : [?gourdes, ?dollars].join(' · ');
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
  Future<double?> commission() async => ((await api.dio.get<Map<String, dynamic>>('/v1/commission')).data!['percent'] as num?)?.toDouble();
  Future<void> setCommission(double percent) => api.dio.put<void>('/v1/admin/commission', data: {'percent': percent});
  Future<double?> exchangeRate() async => ((await api.dio.get<Map<String, dynamic>>('/v1/exchange-rate')).data!['htgPerUsd'] as num?)?.toDouble();
  Future<void> setExchangeRate(double rate) => api.dio.put<void>('/v1/admin/exchange-rate', data: {'htgPerUsd': rate});
  Future<void> setPlanPrices(String code, int? htg, int usd) => api.dio.put<void>('/v1/admin/plans/$code', data: {'priceHtg': htg, 'priceUsd': usd});
  Future<void> grant(String username, String plan, {String creator = ''}) =>
      api.dio.post<void>('/v1/admin/subscriptions', data: {'username': username, 'plan': plan, if (creator.isNotEmpty) 'creator': creator});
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
final commissionProvider = FutureProvider.autoDispose((ref) {
  ref.watch(sessionProvider);
  return ref.watch(billingRepositoryProvider).commission();
});

/// 22.5 donne « 22,5 % ».
String percentLabel(double value) => '${value == value.roundToDouble() ? value.round() : value.toString().replaceAll('.', ',')} %';
final exchangeRateProvider = FutureProvider.autoDispose((ref) {
  ref.watch(sessionProvider);
  return ref.watch(billingRepositoryProvider).exchangeRate();
});
