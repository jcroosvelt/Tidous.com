import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_client.dart';
import '../../auth/presentation/session_provider.dart';
import '../../video/data/video_repository.dart';

typedef Playlist = ({String id, String title, bool public, int count, bool contains});
typedef PlaylistDetail = ({String title, bool public, String owner, bool mine, List<Video> items});
typedef StudioStats = ({int publications, int views, int views28, int likes, int comments, int followers, int subscribers});

class LibraryRepository {
  LibraryRepository(this.api);
  final ApiClient api;

  Future<Map<String, dynamic>> _get(String path) async => (await api.dio.get<Map<String, dynamic>>(path)).data!;
  List<Video> _videos(Map<String, dynamic> data) => [for (final v in data['items'] as List) Video.fromJson(v as Map<String, dynamic>)];
  List<Playlist> _lists(Map<String, dynamic> data) => [
    for (final l in data['items'] as List) (id: l['id'] as String, title: l['title'] as String, public: l['public'] as bool, count: l['count'] as int, contains: l['contains'] as bool? ?? false),
  ];

  Future<List<Video>> history() async => _videos(await _get('/v1/history'));
  Future<void> forget([String? videoId]) => api.dio.delete<void>(videoId == null ? '/v1/history' : '/v1/history/$videoId');

  Future<List<Playlist>> playlists({String? video}) async => _lists(await _get(video == null ? '/v1/playlists' : '/v1/playlists?video=$video'));
  Future<List<Playlist>> creatorPlaylists(String username) async => _lists(await _get('/v1/creators/$username/playlists'));
  Future<PlaylistDetail> playlist(String id) async {
    final d = await _get('/v1/playlists/$id');
    return (title: d['title'] as String, public: d['public'] as bool, owner: d['owner'] as String, mine: d['mine'] as bool, items: _videos(d));
  }

  Future<String> create(String title, bool public) async => (await api.dio.post<Map<String, dynamic>>('/v1/playlists', data: {'title': title, 'public': public})).data!['id'] as String;
  Future<void> rename(String id, String title, bool public) => api.dio.put<void>('/v1/playlists/$id', data: {'title': title, 'public': public});
  Future<void> delete(String id) => api.dio.delete<void>('/v1/playlists/$id');
  Future<void> setIn(String id, String videoId, bool present) => api.dio.put<void>('/v1/playlists/$id/videos/$videoId', data: {'present': present});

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
final playlistsProvider = FutureProvider.autoDispose((ref) {
  ref.watch(sessionProvider);
  return ref.watch(libraryRepositoryProvider).playlists();
});
final creatorPlaylistsProvider = FutureProvider.autoDispose.family<List<Playlist>, String>((ref, username) {
  ref.watch(sessionProvider);
  return ref.watch(libraryRepositoryProvider).creatorPlaylists(username);
});
final playlistProvider = FutureProvider.autoDispose.family<PlaylistDetail, String>((ref, id) {
  ref.watch(sessionProvider);
  return ref.watch(libraryRepositoryProvider).playlist(id);
});
final studioProvider = FutureProvider.autoDispose((ref) {
  ref.watch(sessionProvider);
  return ref.watch(libraryRepositoryProvider).studio();
});
