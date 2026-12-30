import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_client.dart';
import '../../../core/network/list_limit.dart';
import '../../auth/presentation/session_provider.dart';
import '../../video/data/video_repository.dart';

class Comment {
  Comment.fromJson(Map<String, dynamic> j)
    : id = j['id'] as String,
      parentId = j['parentId'] as String?,
      authorId = j['authorId'] as String? ?? '',
      author = j['author'] as String,
      body = j['body'] as String,
      likes = j['likes'] as int? ?? 0,
      liked = j['liked'] as bool? ?? false,
      edited = j['edited'] as bool? ?? false,
      mine = j['mine'] as bool? ?? false,
      canDelete = j['canDelete'] as bool? ?? false,
      createdAt = DateTime.tryParse(j['createdAt'] as String? ?? '') ?? DateTime(0);
  final DateTime createdAt;
  final String id, authorId, author, body;
  final String? parentId;
  final int likes;
  final bool liked, edited, mine, canDelete;
}

typedef Comments = ({bool enabled, int total, bool more, List<Comment> items});
typedef CommentsKey = ({String videoId, String sort});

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
      subscriptionUsd = j['subscriptionUsd'] as int?,
      subscribed = j['subscribed'] as bool? ?? false,
      hasAvatar = (j['pictures'] as Map?)?['avatar'] == true,
      hasBanner = (j['pictures'] as Map?)?['banner'] == true,
      publications = j['publications'] as int? ?? 0,
      likes = j['likes'] as int? ?? 0,
      following = j['following'] as int? ?? 0,
      joinedAt = DateTime.tryParse(j['joinedAt'] as String? ?? ''),
      verified = j['verified'] as bool? ?? false;
  final bool subscribed, hasAvatar, hasBanner, verified;
  final String username, displayName, bio;
  final int followers, views, publications, likes, following;
  final DateTime? joinedAt;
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
  Future<Comments> comments(String videoId, String sort, int limit) async {
    final data = await _get('/v1/videos/$videoId/comments', {'sort': sort, if (limit > 50) 'limit': limit});
    final items = [for (final item in data['items'] as List) Comment.fromJson(item as Map<String, dynamic>)];
    return (enabled: data['enabled'] as bool? ?? true, total: data['total'] as int? ?? items.length, more: data['more'] as bool? ?? false, items: items);
  }

  Future<void> addComment(String videoId, String body, {String? parentId}) => api.dio.post<void>('/v1/videos/$videoId/comments', data: {'body': body, 'parentId': ?parentId});
  Future<void> editComment(String id, String body) => api.dio.put<void>('/v1/comments/$id', data: {'body': body});
  Future<void> deleteComment(String id) => api.dio.delete<void>('/v1/comments/$id');
  Future<void> likeComment(String id, bool liked) => api.dio.put<void>('/v1/comments/$id/like', data: {'liked': liked});
  Future<void> reportComment(String id, String reason) => api.dio.post<void>('/v1/comments/$id/reports', data: {'reason': reason});
  Future<void> enableComments(String videoId, bool enabled) => api.dio.put<void>('/v1/videos/$videoId/comments-enabled', data: {'enabled': enabled});
  Future<void> block(String userId) => api.dio.put<void>('/v1/users/$userId/block');

  Future<Channel> channel(String username) async => Channel.fromJson(await _get('/v1/creators/$username'));
  Future<void> follow(String username, bool follow) => follow ? api.dio.put<void>('/v1/creators/$username/follow') : api.dio.delete<void>('/v1/creators/$username/follow');

  Future<List<Video>> videos({String? q, String? author}) => _list('/v1/videos', Video.fromJson, {'q': ?q, 'author': ?author});

  /// Les publications, page par page ; [before] est le repère rendu par la page précédente.
  /// [following] : seulement les créateurs suivis ou payés.
  Future<Reels> posts({bool following = false, String? before, String? q}) async {
    final data = await _get('/v1/videos', {if (following) 'following': 'true', 'before': ?before, if (q != null && q.isNotEmpty) 'q': q});
    return (items: [for (final item in data['items'] as List) Video.fromJson(item as Map<String, dynamic>)], next: data['nextBefore'] as String?);
  }

  /// Les plus regardées des 7 derniers jours.
  Future<List<Video>> trending() => _list('/v1/videos', Video.fromJson, {'trending': 'true', 'limit': 30});

  /// Publications publiques d'un créateur, par pages de 30.
  Future<({List<Video> items, String? next})> published(String username, [String? before]) async {
    final data = await _get('/v1/videos', {'limit': 30, 'author': username, 'before': ?before});
    return (items: [for (final item in data['items'] as List) Video.fromJson(item as Map<String, dynamic>)], next: data['nextBefore'] as String?);
  }

  Future<List<CreatorHit>> creators(String q) => _list('/v1/creators', (j) => (username: j['username'] as String, displayName: j['displayName'] as String), {'q': q});
}

final socialRepositoryProvider = Provider((ref) => SocialRepository(ref.watch(apiClientProvider)));

final commentsLimitProvider = NotifierProvider.autoDispose.family<ListLimit, int, String>((_) => ListLimit(50));

/// Rechargées quand l'utilisateur change.
final commentsProvider = FutureProvider.autoDispose.family<Comments, CommentsKey>((ref, key) {
  ref.watch(sessionProvider);
  return ref.watch(socialRepositoryProvider).comments(key.videoId, key.sort, ref.watch(commentsLimitProvider(key.videoId)));
});
final channelProvider = FutureProvider.autoDispose.family<Channel, String>((ref, username) {
  ref.watch(sessionProvider);
  return ref.watch(socialRepositoryProvider).channel(username);
});
final authorVideosProvider = FutureProvider.autoDispose.family<({List<Video> items, String? next}), String>((ref, username) {
  ref.watch(sessionProvider);
  return ref.watch(socialRepositoryProvider).published(username);
});
typedef Reels = ({List<Video> items, String? next});

/// La première page des nouveautés d'Explorer, ou des résultats d'une recherche.
final explorePostsProvider = FutureProvider.autoDispose.family<Reels, String>((ref, q) {
  ref.watch(sessionProvider);
  return ref.watch(socialRepositoryProvider).posts(q: q);
});

final postsProvider = FutureProvider.autoDispose.family<Reels, bool>((ref, following) {
  ref.watch(sessionProvider);
  return ref.watch(socialRepositoryProvider).posts(following: following);
});
final trendingProvider = FutureProvider.autoDispose((ref) {
  ref.watch(sessionProvider);
  return ref.watch(socialRepositoryProvider).trending();
});
final searchProvider = FutureProvider.autoDispose.family<List<CreatorHit>, String>((ref, q) {
  ref.watch(sessionProvider);
  return ref.watch(socialRepositoryProvider).creators(q);
});
