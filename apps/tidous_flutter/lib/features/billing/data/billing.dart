import '../../../core/i18n/i18n.dart';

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

/// Ce qui est dû à un créateur pour une période (du 25 au 24), ou ce qui lui a été versé.
class Payout {
  Payout.fromJson(Map<String, dynamic> j)
    : username = j['username'] as String,
      displayName = j['displayName'] as String,
      period = j['period'] as String,
      sales = j['sales'] as int,
      grossUsd = j['grossUsd'] as int,
      commissionUsd = j['commissionUsd'] as int,
      netUsd = j['netUsd'] as int,
      netHtg = j['netHtg'] as int?,
      status = j['status'] as String,
      method = j['method'] as String?,
      reference = j['reference'] as String?,
      destination = j['destination'] as String?,
      accountMethod = j['accountMethod'] as String?;

  final String username, displayName, period, status;
  final int sales, grossUsd, commissionUsd, netUsd;
  final int? netHtg;
  final String? method, reference, destination, accountMethod;

  /// La période « 2026-07 » se paie du 25/07 au 05/08.
  (String, String) get window {
    final [year, month] = period.split('-').map(int.parse).toList();
    final next = DateTime.utc(year, month + 1);
    String two(int n) => '$n'.padLeft(2, '0');
    return ('25/${two(month)}/$year', '05/${two(next.month)}/${next.year}');
  }
}

/// Le compte sur lequel un créateur veut être payé.
typedef PayoutAccount = ({String method, String holderName, String number, String? detail});

class Plan {
  Plan.fromJson(Map<String, dynamic> j) : code = j['code'] as String, htg = j['priceHtg'] as int?, usd = j['priceUsd'] as int?;
  final String code;
  final int? htg, usd;
  String get label => code == 'annual' ? tr('Annuel') : tr('Mensuel');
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
  Future<void> grant(String username, String plan, {String creator = '', bool paid = false}) =>
      api.dio.post<void>('/v1/admin/subscriptions', data: {'username': username, 'plan': plan, if (creator.isNotEmpty) 'creator': creator, if (paid) 'paid': true});

  Future<List<Payout>> payouts() => _payouts('/v1/admin/payouts');
  Future<PayoutAccount?> payoutAccount() async {
    final a = (await api.dio.get<Map<String, dynamic>>('/v1/creator/payout-account')).data!['account'] as Map<String, dynamic>?;
    return a == null ? null : (method: a['method'] as String, holderName: a['holderName'] as String, number: a['number'] as String, detail: a['detail'] as String?);
  }

  Future<void> setPayoutAccount(PayoutAccount a) =>
      api.dio.put<void>('/v1/creator/payout-account', data: {'method': a.method, 'holderName': a.holderName, 'number': a.number, if (a.method == 'bank') 'detail': a.detail});
  Future<List<Payout>> earnings() => _payouts('/v1/creator/earnings');
  Future<List<Payout>> _payouts(String path) async => [for (final p in (await api.dio.get<Map<String, dynamic>>(path)).data!['items'] as List) Payout.fromJson(p as Map<String, dynamic>)];
  Future<void> recordPayout(Payout p, String method, String reference) =>
      api.dio.post<void>('/v1/admin/payouts', data: {'username': p.username, 'period': p.period, 'method': method, 'reference': reference});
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
final payoutsProvider = FutureProvider.autoDispose((ref) {
  ref.watch(sessionProvider);
  return ref.watch(billingRepositoryProvider).payouts();
});
final payoutAccountProvider = FutureProvider.autoDispose((ref) {
  ref.watch(sessionProvider);
  return ref.watch(billingRepositoryProvider).payoutAccount();
});
final earningsProvider = FutureProvider.autoDispose((ref) {
  ref.watch(sessionProvider);
  return ref.watch(billingRepositoryProvider).earnings();
});
final exchangeRateProvider = FutureProvider.autoDispose((ref) {
  ref.watch(sessionProvider);
  return ref.watch(billingRepositoryProvider).exchangeRate();
});
