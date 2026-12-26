import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_client.dart';
import '../../auth/presentation/session_provider.dart';
import '../../video/data/video_repository.dart';

class Comment {
  Comment.fromJson(Map<String, dynamic> j) : id = j['id'] as String, author = j['author'] as String, body = j['body'] as String, canDelete = j['canDelete'] as bool? ?? false;
  final String id, author, body;
  final bool canDelete;
}

class Channel {
  Channel.fromJson(Map<String, dynamic> j)
    : username = j['username'] as String,
      displayName = j['displayName'] as String,
      bio = j['bio'] as String? ?? '',
      followers = j['followers'] as int,
      views = j['views'] as int,
      followed = j['followed'] as bool,
      self = j['self'] as bool,
      subscriptionHtg = j['subscriptionHtg'] as int?,
      subscriptionUsd = j['subscriptionUsd'] as int?;
  final String username, displayName, bio;
  final int followers, views;
  final bool followed, self;
  final int? subscriptionHtg, subscriptionUsd;
}

typedef CreatorHit = ({String username, String displayName});

class SocialRepository {
  SocialRepository(this.api);
  final ApiClient api;

  Future<Map<String, dynamic>> _get(String path, [Map<String, dynamic>? query]) async => (await api.dio.get<Map<String, dynamic>>(path, queryParameters: query)).data!;
  Future<List<T>> _list<T>(String path, T Function(Map<String, dynamic>) from, [Map<String, dynamic>? query]) async => [
    for (final item in (await _get(path, query))['items'] as List) from(item as Map<String, dynamic>),
  ];

  Future<void> react(String videoId, int value) => api.dio.put<void>('/v1/videos/$videoId/reaction', data: {'value': value});
  Future<List<Comment>> comments(String videoId) => _list('/v1/videos/$videoId/comments', Comment.fromJson);
  Future<void> addComment(String videoId, String body) => api.dio.post<void>('/v1/videos/$videoId/comments', data: {'body': body});
  Future<void> deleteComment(String id) => api.dio.delete<void>('/v1/comments/$id');

  Future<Channel> channel(String username) async => Channel.fromJson(await _get('/v1/creators/$username'));
  Future<void> follow(String username, bool follow) => follow ? api.dio.put<void>('/v1/creators/$username/follow') : api.dio.delete<void>('/v1/creators/$username/follow');

  Future<List<Video>> videos({String? q, String? author, bool shorts = false}) => _list('/v1/videos', Video.fromJson, {'q': ?q, 'author': ?author, if (shorts) 'shorts': 'true'});
  Future<List<CreatorHit>> creators(String q) => _list('/v1/creators', (j) => (username: j['username'] as String, displayName: j['displayName'] as String), {'q': q});
}

final socialRepositoryProvider = Provider((ref) => SocialRepository(ref.watch(apiClientProvider)));

/// Rechargées quand l'utilisateur change.
final commentsProvider = FutureProvider.autoDispose.family<List<Comment>, String>((ref, id) {
  ref.watch(sessionProvider);
  return ref.watch(socialRepositoryProvider).comments(id);
});
final channelProvider = FutureProvider.autoDispose.family<Channel, String>((ref, username) {
  ref.watch(sessionProvider);
  return ref.watch(socialRepositoryProvider).channel(username);
});
final authorVideosProvider = FutureProvider.autoDispose.family<List<Video>, String>((ref, username) {
  ref.watch(sessionProvider);
  return ref.watch(socialRepositoryProvider).videos(author: username);
});
final shortsProvider = FutureProvider.autoDispose((ref) {
  ref.watch(sessionProvider);
  return ref.watch(socialRepositoryProvider).videos(shorts: true);
});
final searchProvider = FutureProvider.autoDispose.family<({List<CreatorHit> creators, List<Video> videos}), String>((ref, q) async {
  ref.watch(sessionProvider);
  final repository = ref.watch(socialRepositoryProvider);
  final results = await (repository.creators(q), repository.videos(q: q)).wait;
  return (creators: q.isEmpty ? <CreatorHit>[] : results.$1, videos: results.$2);
});
