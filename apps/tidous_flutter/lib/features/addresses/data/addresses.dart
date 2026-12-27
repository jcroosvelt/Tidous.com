import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_client.dart';
import '../../../core/web/site.dart';
import '../../auth/presentation/session_provider.dart';

typedef Address = ({
  bool verified,
  bool eligible,
  bool live,
  int followers,
  int required,
  String baseDomain,
  String? handle,
  String? domain,
  String domainStatus,
  ({String name, String value})? record,
});
typedef PendingDomain = ({String creatorId, String username, String domain, bool active});

class AddressRepository {
  AddressRepository(this.api);
  final ApiClient api;

  Future<Map<String, dynamic>> _get(String path) async => (await api.dio.get<Map<String, dynamic>>(path)).data!;

  Future<Address> mine() async {
    final d = await _get('/v1/addresses/me');
    final record = d['record'] as Map<String, dynamic>?;
    return (
      verified: d['verified'] as bool,
      eligible: d['eligible'] as bool,
      live: d['live'] as bool,
      followers: d['followers'] as int,
      required: d['required'] as int,
      baseDomain: d['baseDomain'] as String,
      handle: d['handle'] as String?,
      domain: d['domain'] as String?,
      domainStatus: d['domainStatus'] as String,
      record: record == null ? null : (name: record['name'] as String, value: record['value'] as String),
    );
  }

  Future<void> setHandle(String handle) => api.dio.put<void>('/v1/addresses/me/handle', data: {'handle': handle});
  Future<void> setDomain(String domain) => api.dio.put<void>('/v1/addresses/me/domain', data: {'domain': domain});
  Future<String> checkDomain() async => (await api.dio.post<Map<String, dynamic>>('/v1/addresses/me/domain/check')).data!['domainStatus'] as String;
  Future<void> removeDomain() => api.dio.delete<void>('/v1/addresses/me/domain');

  Future<List<PendingDomain>> domains() async => [
    for (final d in (await _get('/v1/addresses/domains'))['items'] as List)
      (creatorId: d['creatorId'] as String, username: d['username'] as String, domain: d['domain'] as String, active: d['status'] == 'active'),
  ];
  Future<void> activate(String creatorId) => api.dio.post<void>('/v1/addresses/domains/$creatorId/activate');

  /// Créateur à qui appartient [host], ou null.
  Future<String?> resolve(String host) async {
    try {
      return (await api.dio.get<Map<String, dynamic>>('/v1/addresses/resolve', queryParameters: {'host': host})).data!['username'] as String;
    } catch (_) {
      return null;
    }
  }
}

final addressRepositoryProvider = Provider((ref) => AddressRepository(ref.watch(apiClientProvider)));

final addressProvider = FutureProvider.autoDispose((ref) {
  ref.watch(sessionProvider);
  return ref.watch(addressRepositoryProvider).mine();
});
final pendingDomainsProvider = FutureProvider.autoDispose((ref) => ref.watch(addressRepositoryProvider).domains());

/// Hôte à faire reconnaître : une adresse autre que celle de développement ou de l'hébergeur, ouverte à la racine.
String? creatorHost(Uri page) {
  if (!page.scheme.startsWith('http') || const ['localhost', '127.0.0.1', siteDomain, 'www.$siteDomain'].contains(page.host) || page.host.endsWith('.vercel.app')) return null;
  return page.path == '/' && (page.fragment.isEmpty || page.fragment == '/') ? page.host : null;
}

/// Page à ouvrir quand le site est visité par l'adresse d'un créateur.
final hostCreatorProvider = FutureProvider((ref) async {
  final host = creatorHost(Uri.base);
  return host == null ? null : await ref.watch(addressRepositoryProvider).resolve(host);
});
