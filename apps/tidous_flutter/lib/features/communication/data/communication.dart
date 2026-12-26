import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_client.dart';
import '../../auth/presentation/session_provider.dart';

/// Ce que le serveur active : seuls ces écrans et boutons apparaissent. Le serveur revérifie tout.
typedef Modules = ({bool video, bool live});

/// De quoi entrer dans une salle : l'adresse et un jeton court délivré par le serveur.
typedef RoomAccess = ({String id, String url, String token});
typedef CallAccess = ({RoomAccess room, String with_});
typedef LiveAccess = ({RoomAccess room, String title, String author, bool host});
typedef LiveItem = ({String id, String title, String author, bool subscribers, int viewers, bool locked, bool mine});
typedef CallOffer = ({bool available, int? htg, int? usd, int? minutes, bool paid});
typedef CallEntry = ({String status, bool outgoing, String with_, DateTime at, int? seconds});
typedef CallDue = ({String with_, bool bought});

class CommunicationRepository {
  CommunicationRepository(this.api);
  final ApiClient api;
  static const _base = '/v1/communication';

  Future<Map<String, dynamic>> _get(String path) async => (await api.dio.get<Map<String, dynamic>>('$_base$path')).data!;
  Future<Map<String, dynamic>> _post(String path, [Object? data]) async => (await api.dio.post<Map<String, dynamic>>('$_base$path', data: data)).data!;
  RoomAccess _room(Map<String, dynamic> d) => (id: d['id'] as String, url: d['url'] as String, token: d['token'] as String);
  CallAccess _call(Map<String, dynamic> d) => (room: _room(d), with_: d['with'] as String);
  LiveAccess _live(Map<String, dynamic> d) => (room: _room(d), title: d['title'] as String, author: d['author'] as String, host: d['host'] as bool);

  Future<Modules> modules() async {
    final d = await _get('/config');
    return (video: d['video'] == true, live: d['live'] == true);
  }

  Future<CallOffer> offer(String username) async {
    final d = await _get('/calls/offer/$username');
    return (available: d['available'] as bool, htg: d['priceHtg'] as int?, usd: d['priceUsd'] as int?, minutes: d['minutes'] as int?, paid: d['paid'] as bool);
  }

  Future<({int? htg, int? usd, int? minutes})> callPrice() async {
    final d = await _get('/calls/price');
    return (htg: d['priceHtg'] as int?, usd: d['priceUsd'] as int?, minutes: d['minutes'] as int?);
  }

  Future<void> setCallPrice(int? htg, int? usd, int? minutes) => api.dio.put<void>('$_base/calls/price', data: {'priceHtg': htg, 'priceUsd': usd, 'minutes': minutes});
  Future<void> sellCall(String username, String creator, bool paid) => api.dio.post<void>('$_base/calls/sales', data: {'username': username, 'creator': creator, 'paid': paid});

  Future<CallAccess> call(String username) async => _call(await _post('/calls', {'username': username}));
  Future<CallAccess> answer(String id) async => _call(await _post('/calls/$id/answer'));
  Future<({String status, int? secondsLeft})> callStatus(String id) async {
    final d = await _get('/calls/$id');
    return (status: d['status'] as String, secondsLeft: d['secondsLeft'] as int?);
  }
  Future<void> endCall(String id) => api.dio.post<void>('$_base/calls/$id/end');

  Future<({String id, String from})?> incoming() async {
    final call = (await _get('/calls/incoming'))['call'] as Map<String, dynamic>?;
    return call == null ? null : (id: call['id'] as String, from: call['from'] as String);
  }

  Future<({List<CallDue> due, List<CallEntry> items})> calls() async {
    final d = await _get('/calls');
    return (
      due: [for (final c in d['due'] as List) (with_: c['with'] as String, bought: c['bought'] as bool)],
      items: [
        for (final c in d['items'] as List)
          (status: c['status'] as String, outgoing: c['outgoing'] as bool, with_: c['with'] as String, at: DateTime.parse(c['at'] as String).toLocal(), seconds: c['seconds'] as int?),
      ],
    );
  }

  Future<List<LiveItem>> lives() async => [
    for (final l in (await _get('/live'))['items'] as List)
      (id: l['id'] as String, title: l['title'] as String, author: l['author'] as String, subscribers: l['access'] == 'subscribers', viewers: l['viewers'] as int, locked: l['locked'] as bool, mine: l['mine'] as bool),
  ];

  Future<LiveAccess> startLive(String title, bool subscribers, List<String> performerIds) async =>
      _live(await _post('/live', {'title': title, 'access': subscribers ? 'subscribers' : 'free', 'performerIds': performerIds, 'attestRights': true}));
  Future<LiveAccess> joinLive(String id) async => _live(await _post('/live/$id/join'));
  Future<void> watchLive(String id) => api.dio.get<void>('$_base/live/$id');
  Future<void> say(String id, String body) => api.dio.post<void>('$_base/live/$id/chat', data: {'body': body});
  Future<void> endLive(String id) => api.dio.post<void>('$_base/live/$id/end');
  Future<void> removeViewer(String id, String username) => api.dio.post<void>('$_base/live/$id/remove', data: {'username': username});
  Future<void> reportLive(String id, String reason) => api.dio.post<void>('$_base/live/$id/reports', data: {'reason': reason});
  Future<void> decideLive(String reportId, bool stop) => api.dio.post<void>('$_base/live/reports/$reportId', data: {'approve': stop});
}

final communicationProvider = Provider((ref) => CommunicationRepository(ref.watch(apiClientProvider)));

final modulesProvider = FutureProvider<Modules>((ref) async {
  try {
    return await ref.watch(communicationProvider).modules();
  } catch (_) {
    return (video: false, live: false);
  }
});

final livesProvider = FutureProvider.autoDispose((ref) {
  ref.watch(sessionProvider);
  return ref.watch(communicationProvider).lives();
});
final callsProvider = FutureProvider.autoDispose((ref) {
  ref.watch(sessionProvider);
  return ref.watch(communicationProvider).calls();
});
final callOfferProvider = FutureProvider.autoDispose.family<CallOffer, String>((ref, username) {
  ref.watch(sessionProvider);
  return ref.watch(communicationProvider).offer(username);
});
final callPriceProvider = FutureProvider.autoDispose((ref) {
  ref.watch(sessionProvider);
  return ref.watch(communicationProvider).callPrice();
});
