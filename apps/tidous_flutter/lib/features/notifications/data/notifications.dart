import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_client.dart';
import '../../auth/presentation/session_provider.dart';

class AppNotification {
  AppNotification.fromJson(Map<String, dynamic> j)
    : kind = j['kind'] as String,
      actor = j['actor'] as String?,
      videoId = j['videoId'] as String?,
      title = j['title'] as String?,
      read = j['read'] as bool,
      at = DateTime.parse(j['createdAt'] as String).toLocal();
  final String kind;
  final String? actor, videoId, title;
  final bool read;
  final DateTime at;

  String get text => switch (kind) {
    'follow' => '@$actor vous suit.',
    'comment' => '@$actor a commenté « $title ».',
    'like' => '@$actor aime « $title ».',
    'published' => '« $title » est publiée.',
    'rejected' => '« $title » a été refusée.',
    'removed' => '« $title » a été retirée.',
    'new_story' => '@$actor a ajouté une story.',
    _ => '@$actor a publié « $title ».',
  };
}

typedef Inbox = ({List<AppNotification> items, int unread, int unreadMessages});

/// Rechargée toutes les 20 s tant qu'un écran l'affiche.
final inboxProvider = FutureProvider.autoDispose<Inbox>((ref) async {
  const empty = (items: <AppNotification>[], unread: 0, unreadMessages: 0);
  if (ref.watch(sessionProvider).value == null) return empty;
  final data = (await ref.watch(apiClientProvider).dio.get<Map<String, dynamic>>('/v1/notifications')).data!;
  if (data['unread'] == null) return empty;
  final timer = Timer(const Duration(seconds: 20), ref.invalidateSelf);
  ref.onDispose(timer.cancel);
  return (items: [for (final item in data['items'] as List) AppNotification.fromJson(item as Map<String, dynamic>)], unread: data['unread'] as int, unreadMessages: data['unreadMessages'] as int);
});
