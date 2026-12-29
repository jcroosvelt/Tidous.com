import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_client.dart';
import '../../auth/presentation/session_provider.dart';
import '../../video/data/video_repository.dart';

typedef StudioStats = ({int publications, int views, int views28, int likes, int comments, int followers, int subscribers});

typedef Counts = ({int views, int comments, int followers});

/// Ce qu'une période a donné, à côté de la période d'avant.
typedef Analytics = ({List<({String date, int views})> series, Counts now, Counts previous, List<({Video video, int views})> top});

class LibraryRepository {
  LibraryRepository(this.api);
  final ApiClient api;

  Future<Map<String, dynamic>> _get(String path) async => (await api.dio.get<Map<String, dynamic>>(path)).data!;
  List<Video> _videos(Map<String, dynamic> data) => [for (final v in data['items'] as List) Video.fromJson(v as Map<String, dynamic>)];
  Future<List<Video>> history() async => _videos(await _get('/v1/history'));
  Future<void> forget([String? videoId]) => api.dio.delete<void>(videoId == null ? '/v1/history' : '/v1/history/$videoId');

  Future<StudioStats> studio() async {
    final d = await _get('/v1/creator/studio');
    int n(String key) => d[key] as int;
    return (publications: n('publications'), views: n('views'), views28: n('views28'), likes: n('likes'), comments: n('comments'), followers: n('followers'), subscribers: n('subscribers'));
  }

  Future<Analytics> analytics(int days) async {
    final d = await _get('/v1/creator/analytics?days=$days&offset=${DateTime.now().timeZoneOffset.inMinutes}');
    Counts counts(Map<String, dynamic> j) => (views: j['views'] as int, comments: j['comments'] as int, followers: j['followers'] as int);
    return (
      series: [for (final day in d['series'] as List) (date: (day as Map<String, dynamic>)['date'] as String, views: day['views'] as int)],
      now: counts(d),
      previous: counts(d['previous'] as Map<String, dynamic>),
      top: [for (final v in d['top'] as List) (video: Video.fromJson(v as Map<String, dynamic>), views: v['periodViews'] as int)],
    );
  }

  Future<void> editVideo(
    String id, {
    required String title,
    required String description,
    required bool private,
    required String access,
    int? priceHtg,
    int? priceUsd,
    bool reschedule = false,
    DateTime? publishAt,
  }) => api.dio.put<void>(
    '/v1/videos/$id',
    data: {
      'title': title,
      'description': description,
      'visibility': private ? 'private' : 'public',
      'access': access,
      if (access == 'paid') ...{'priceHtg': priceHtg, 'priceUsd': priceUsd},
      // Nul avec [reschedule] : publier sans attendre.
      if (reschedule) 'publishAt': publishAt?.toUtc().toIso8601String(),
    },
  );

  Future<void> deleteVideo(String id) => api.dio.delete<void>('/v1/videos/$id');
  Future<void> retryVideo(String id) => api.dio.post<void>('/v1/videos/$id/retry');
}

final libraryRepositoryProvider = Provider((ref) => LibraryRepository(ref.watch(apiClientProvider)));

final historyProvider = FutureProvider.autoDispose((ref) {
  ref.watch(sessionProvider);
  return ref.watch(libraryRepositoryProvider).history();
});
final analyticsProvider = FutureProvider.autoDispose.family<Analytics, int>((ref, days) {
  ref.watch(sessionProvider);
  return ref.watch(libraryRepositoryProvider).analytics(days);
});
final studioProvider = FutureProvider.autoDispose((ref) {
  ref.watch(sessionProvider);
  return ref.watch(libraryRepositoryProvider).studio();
});
