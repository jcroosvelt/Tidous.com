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
      deductedUsd = j['deductedUsd'] as int,
      netHtg = j['netHtg'] as int?,
      status = j['status'] as String,
      method = j['method'] as String?,
      reference = j['reference'] as String?,
      destination = j['destination'] as String?,
      accountMethod = j['accountMethod'] as String?,
      accountChanged = j['accountChanged'] as bool? ?? false;

  final String username, displayName, period, status;
  final int sales, grossUsd, commissionUsd, netUsd, deductedUsd;
  final int? netHtg;
  final String? method, reference, destination, accountMethod;

  /// Compte de paiement changé depuis moins de 7 jours.
  final bool accountChanged;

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

/// Un abonnement qui se renouvelle seul.
class Subscription {
  Subscription.fromJson(Map<String, dynamic> j)
    : id = j['id'] as String,
      creator = j['creator'] as String?,
      months = j['months'] as int,
      amountMinor = j['amountMinor'] as int,
      currency = j['currency'] as String,
      late = j['status'] == 'past_due',
      renewsAt = DateTime.parse(j['renewsAt'] as String).toLocal();
  final String id, currency;
  final String? creator;
  final int months, amountMinor;
  final bool late;
  final DateTime renewsAt;
}

/// Une commande, vue par l'acheteur ou par l'administrateur.
class Order {
  Order.fromJson(Map<String, dynamic> j)
    : id = j['id'] as String,
      kind = j['kind'] as String,
      status = j['status'] as String,
      amountMinor = j['amountMinor'] as int,
      amountUsd = j['amountUsd'] as int?,
      currency = j['currency'] as String,
      test = j['test'] as bool,
      createdAt = DateTime.parse(j['createdAt'] as String).toLocal(),
      buyer = j['buyer'] as String?,
      creator = j['creator'] as String?,
      title = j['title'] as String?,
      paymentUrl = j['paymentUrl'] as String?,
      toRefund = j['toRefund'] as bool? ?? false;

  final String id, kind, status, currency;
  final int amountMinor;
  final int? amountUsd;
  final bool test;
  final DateTime createdAt;
  final String? buyer, creator, title, paymentUrl;

  /// Payée en trop (ancien prix ou deux fois) : l'administrateur doit rembourser.
  final bool toRefund;

  /// Le montant dans la devise où il a été payé.
  String get amount => currency == 'HTG' ? money(amountMinor, null, 'HTG') : money(null, amountMinor, 'USD');
}

typedef Finance = ({int sales, int platform, int refunded, int owed, int paid, int test, int orders, int errors});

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
  // Le prix en gourdes suit le taux de change.
  Future<void> setPlanPrices(String code, int usd) => api.dio.put<void>('/v1/admin/plans/$code', data: {'priceHtg': null, 'priceUsd': usd});
  Future<void> grant(String username, String plan) => api.dio.post<void>('/v1/admin/subscriptions', data: {'username': username, 'plan': plan});

  Future<List<Subscription>> subscriptions() async => [
    for (final item in (await api.dio.get<Map<String, dynamic>>('/v1/subscriptions/mine')).data!['items'] as List) Subscription.fromJson(item as Map<String, dynamic>),
  ];
  Future<void> cancelSubscription(String id) => api.dio.post<void>('/v1/subscriptions/$id/cancel');

  Future<({bool available, bool test, bool recurring, List<String> methods, List<String> unavailable})> paymentsConfig() async {
    final data = (await api.dio.get<Map<String, dynamic>>('/v1/payments/config')).data!;
    return (available: data['available'] as bool, test: data['test'] as bool, recurring: data['recurring'] as bool? ?? false, methods: [...?(data['methods'] as List?)?.cast<String>()], unavailable: [...(data['unavailable'] as List? ?? const ['card']).cast<String>()]);
  }

  Future<Order> createOrder(Map<String, dynamic> item, String key) async => Order.fromJson((await api.dio.post<Map<String, dynamic>>('/v1/orders', data: {...item, 'idempotencyKey': key})).data!);

  /// Le serveur interroge le fournisseur de paiement.
  Future<Order> check(String id) async => Order.fromJson((await api.dio.post<Map<String, dynamic>>('/v1/orders/$id/check')).data!);

  /// Paiement de test seulement.
  Future<Order> simulate(String id, bool success) async =>
      Order.fromJson((await api.dio.post<Map<String, dynamic>>('/v1/payments/sandbox/$id', data: {'outcome': success ? 'succeeded' : 'failed'})).data!);
  Future<List<Order>> myOrders() => _orders('/v1/orders/mine');
  Future<List<Order>> allOrders() => _orders('/v1/admin/orders');
  Future<List<Order>> _orders(String path) async => [for (final o in (await api.dio.get<Map<String, dynamic>>(path)).data!['items'] as List) Order.fromJson(o as Map<String, dynamic>)];
  Future<void> refund(String id, String reference) => api.dio.post<void>('/v1/admin/orders/$id/refund', data: {'reference': reference});
  Future<Finance> finance() async {
    final d = (await api.dio.get<Map<String, dynamic>>('/v1/admin/finance')).data!;
    int n(String key) => d[key] as int;
    return (sales: n('salesUsd'), platform: n('platformUsd'), refunded: n('refundedUsd'), owed: n('owedUsd'), paid: n('paidUsd'), test: n('testUsd'), orders: n('orders'), errors: n('errors'));
  }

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
      api.dio.post<void>('/v1/admin/payouts', data: {'username': p.username, 'period': p.period, 'method': method, 'reference': reference, 'netUsd': p.netUsd, 'destination': p.destination ?? ''});
}

final mySubscriptionsProvider = FutureProvider.autoDispose((ref) {
  ref.watch(sessionProvider);
  return ref.watch(billingRepositoryProvider).subscriptions();
});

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
final paymentsProvider = FutureProvider.autoDispose((ref) => ref.watch(billingRepositoryProvider).paymentsConfig());
final myOrdersProvider = FutureProvider.autoDispose((ref) {
  ref.watch(sessionProvider);
  return ref.watch(billingRepositoryProvider).myOrders();
});
final allOrdersProvider = FutureProvider.autoDispose((ref) {
  ref.watch(sessionProvider);
  return ref.watch(billingRepositoryProvider).allOrders();
});
final financeProvider = FutureProvider.autoDispose((ref) {
  ref.watch(sessionProvider);
  return ref.watch(billingRepositoryProvider).finance();
});
