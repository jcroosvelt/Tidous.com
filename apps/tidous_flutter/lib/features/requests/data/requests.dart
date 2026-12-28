import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_client.dart';
import '../../auth/presentation/session_provider.dart';
import '../../video/data/video_repository.dart';

typedef RequestMedia = ({String id, String kind, String status, String? thumbnailUrl});

/// Une commande privée, passée ou reçue.
class CustomRequest {
  CustomRequest.fromJson(Map<String, dynamic> j)
    : id = j['id'] as String,
      status = j['status'] as String,
      details = j['details'] as String,
      outgoing = j['outgoing'] as bool,
      creator = j['creator'] as String,
      client = j['client'] as String,
      priceUsd = j['priceUsd'] as int?,
      priceHtg = j['priceHtg'] as int?,
      days = j['days'] as int?,
      createdAt = DateTime.parse(j['createdAt'] as String).toLocal(),
      dueAt = j['dueAt'] == null ? null : DateTime.parse(j['dueAt'] as String).toLocal(),
      media = [
        for (final m in j['media'] as List)
          (id: m['id'] as String, kind: m['kind'] as String, status: m['status'] as String, thumbnailUrl: m['thumbnailUrl'] == null ? null : mediaAddress(m['thumbnailUrl'] as String)),
      ];
  final String id, status, details, creator, client;
  final bool outgoing;
  final int? priceUsd, priceHtg, days;
  final DateTime createdAt;
  final DateTime? dueAt;
  final List<RequestMedia> media;
}

class RequestsRepository {
  RequestsRepository(this.api);
  final ApiClient api;
  static const _base = '/v1/custom-requests';

  Future<Map<String, dynamic>> _get(String path) async => (await api.dio.get<Map<String, dynamic>>('$_base$path')).data!;

  Future<List<CustomRequest>> list() async => [for (final r in (await _get(''))['items'] as List) CustomRequest.fromJson(r as Map<String, dynamic>)];
  Future<bool> offered(String creator) async => (await _get('/offer/$creator'))['available'] as bool;
  Future<bool> accepts() async => (await _get('/settings'))['accepts'] as bool;
  Future<void> setAccepts(bool accepts) => api.dio.put<void>('$_base/settings', data: {'accepts': accepts});
  Future<void> create(String creator, String details) => api.dio.post<void>(_base, data: {'creator': creator, 'details': details});
  Future<void> quote(String id, int usd, int? htg, int days) => api.dio.post<void>('$_base/$id/quote', data: {'priceUsd': usd, 'priceHtg': ?htg, 'days': days});

  /// « decline », « cancel » ou « deliver ».
  Future<void> act(String id, String action) => api.dio.post<void>('$_base/$id/$action');
}

final requestsRepositoryProvider = Provider((ref) => RequestsRepository(ref.watch(apiClientProvider)));
final requestsProvider = FutureProvider.autoDispose((ref) {
  ref.watch(sessionProvider);
  return ref.watch(requestsRepositoryProvider).list();
});
final requestOfferProvider = FutureProvider.autoDispose.family<bool, String>((ref, creator) async {
  if (ref.watch(sessionProvider).value == null) return false;
  return ref.watch(requestsRepositoryProvider).offered(creator);
});
final acceptsRequestsProvider = FutureProvider.autoDispose((ref) {
  ref.watch(sessionProvider);
  return ref.watch(requestsRepositoryProvider).accepts();
});
