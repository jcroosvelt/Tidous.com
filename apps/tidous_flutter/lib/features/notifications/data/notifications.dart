import '../../../core/i18n/i18n.dart';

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
    'follow' => tr('@{0} vous suit.', [actor]),
    'support_reply' => tr('L’équipe Tidous a répondu à votre message.'),
    'comment' => tr('@{0} a commenté « {1} ».', [actor, title]),
    'like' => tr('@{0} aime « {1} ».', [actor, title]),
    'published' => tr('« {0} » est publiée.', [title]),
    'rejected' => tr('« {0} » a été refusée.', [title]),
    'removed' => tr('« {0} » a été retirée.', [title]),
    'renewed' => actor == null ? tr('Votre abonnement Tidous a été renouvelé.') : tr('Votre abonnement à @{0} a été renouvelé.', [actor]),
    'renewal_failed' => actor == null ? tr('Le renouvellement de votre abonnement Tidous a échoué.') : tr('Le renouvellement de votre abonnement à @{0} a échoué.', [actor]),
    'server_error' => tr('Le serveur a rencontré une erreur.'),
    'app_update' => tr('Une nouvelle version de Tidous est disponible.'),
    'expiring' => actor == null ? tr('Votre abonnement Tidous se termine dans moins de 3 jours.') : tr('Votre abonnement à @{0} se termine dans moins de 3 jours.', [actor]),
    'request' => tr('@{0} vous a passé une commande privée.', [actor]),
    'quote' => tr('@{0} vous propose un prix pour votre commande.', [actor]),
    'request_paid' => tr('@{0} a payé sa commande.', [actor]),
    'request_declined' => tr('@{0} a refusé votre commande.', [actor]),
    'delivered' => tr('@{0} a livré votre commande.', [actor]),
    'live' => tr('@{0} est en direct.', [actor]),
    'new_story' => tr('@{0} a ajouté une story.', [actor]),
    _ => tr('@{0} a publié « {1} ».', [actor, title]),
  };
}

/// La page qu'ouvre un avis, dans la liste comme sur le téléphone.
String notificationPath(String kind, String? actor, String? videoId) => switch (kind) {
  'follow' => '/c/$actor',
  'support_reply' => '/contact',
  'new_story' => '/stories/$actor',
  'live' => '/direct',
  'renewed' || 'renewal_failed' => '/achats',
  'server_error' => '/moderation',
  'app_update' => '/mise-a-jour',
  'expiring' => actor == null ? '/abonnement' : '/c/$actor',
  'request' || 'quote' || 'request_paid' || 'request_declined' || 'delivered' => '/commandes',
  'message' => '/messages',
  'call' => '/appels',
  _ => videoId == null ? '/notifications' : '/video/$videoId',
};

typedef Inbox = ({List<AppNotification> items, bool more, int unread, int unreadMessages, Map<String, int> kinds});

/// Les avis plus anciens que ceux déjà affichés.
Future<({List<AppNotification> items, bool more})> olderNotifications(ApiClient api, List<AppNotification> shown, [String? category]) async {
  final data = (await api.dio.get<Map<String, dynamic>>('/v1/notifications', queryParameters: {'limit': (shown.length + 50).clamp(1, 500), 'category': ?category})).data!;
  final items = [for (final item in data['items'] as List) AppNotification.fromJson(item as Map<String, dynamic>)].where((n) => n.at.isBefore(shown.last.at)).toList();
  return (items: items, more: (data['more'] as bool? ?? false) && items.isNotEmpty);
}

/// Rechargée toutes les 20 s tant qu'un écran l'affiche.
final inboxProvider = FutureProvider.autoDispose<Inbox>((ref) async {
  const empty = (items: <AppNotification>[], more: false, unread: 0, unreadMessages: 0, kinds: <String, int>{});
  if (ref.watch(sessionProvider).value == null) return empty;
  Timer? timer;
  ref.onDispose(() => timer?.cancel());
  final data = (await ref.watch(apiClientProvider).dio.get<Map<String, dynamic>>('/v1/notifications')).data!;
  if (data['unread'] == null) return empty;
  // Une relecture peut avoir remplacé celle-ci pendant l'attente : elle ne programme alors rien.
  if (ref.mounted) timer = Timer(const Duration(seconds: 60), ref.invalidateSelf);
  return (items: [for (final item in data['items'] as List) AppNotification.fromJson(item as Map<String, dynamic>)], more: data['more'] as bool? ?? false, unread: data['unread'] as int, unreadMessages: data['unreadMessages'] as int, kinds: {for (final MapEntry(:key, :value) in (data['unreadKinds'] as Map? ?? const {}).entries) key as String: value as int});
});

/// Les avis d'une seule catégorie : abonnés, « j'aime », commentaires ou autres.
final categoryProvider = FutureProvider.autoDispose.family<({List<AppNotification> items, bool more}), String>((ref, category) async {
  ref.watch(sessionProvider);
  final data = (await ref.watch(apiClientProvider).dio.get<Map<String, dynamic>>('/v1/notifications', queryParameters: {'category': category})).data!;
  return (items: [for (final item in data['items'] as List) AppNotification.fromJson(item as Map<String, dynamic>)], more: data['more'] as bool? ?? false);
});
