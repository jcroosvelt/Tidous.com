import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_client.dart';
import '../../auth/presentation/session_provider.dart';
import '../../video/data/video_repository.dart';

typedef StudioStats = ({int publications, int views, int views28, int likes, int comments, int followers, int subscribers});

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
}

final libraryRepositoryProvider = Provider((ref) => LibraryRepository(ref.watch(apiClientProvider)));

final historyProvider = FutureProvider.autoDispose((ref) {
  ref.watch(sessionProvider);
  return ref.watch(libraryRepositoryProvider).history();
});
final studioProvider = FutureProvider.autoDispose((ref) {
  ref.watch(sessionProvider);
  return ref.watch(libraryRepositoryProvider).studio();
});
