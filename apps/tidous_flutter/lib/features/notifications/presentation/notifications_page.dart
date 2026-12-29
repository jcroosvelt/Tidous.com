import '../../../core/widgets/loading.dart';
import '../../../core/i18n/i18n.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/network/api_client.dart';
import '../../../core/network/api_error.dart';
import '../data/notifications.dart';

class NotificationsPage extends ConsumerStatefulWidget {
  const NotificationsPage({super.key});

  @override
  ConsumerState<NotificationsPage> createState() => _NotificationsPageState();
}

class _NotificationsPageState extends ConsumerState<NotificationsPage> {
  /// La première liste reçue est gardée pour que les nouveautés restent marquées à l'écran.
  Inbox? _shown;

  void _open(AppNotification n) {
    final path = switch (n.kind) {
      'follow' => '/c/${n.actor}',
      'support_reply' => '/contact',
      'new_story' => '/stories/${n.actor}',
      'live' => '/direct',
      'renewed' || 'renewal_failed' => '/achats',
      'request' || 'quote' || 'request_paid' || 'request_declined' || 'delivered' => '/commandes',
      _ => '/video/${n.videoId}',
    };
    context.push(path);
  }

  @override
  Widget build(BuildContext context) {
    final inbox = ref.watch(inboxProvider);
    if (_shown == null && inbox.value != null) {
      _shown = inbox.value;
      // Ouvrir la page vaut lecture.
      if (_shown!.unread > 0) ref.read(apiClientProvider).dio.post<void>('/v1/notifications/read').ignore();
    }
    final items = _shown?.items;
    return Scaffold(
      appBar: AppBar(
        leading: IconButton(tooltip: tr('Retour'), icon: const Icon(Icons.arrow_back), onPressed: () => context.canPop() ? context.pop() : context.go('/')),
        title: Text(tr('Notifications')),
        actions: [IconButton(tooltip: tr('Choix des notifications'), icon: const Icon(Icons.tune), onPressed: () => context.push('/reglages-notifications'))],
      ),
      body: items == null
          ? Center(child: inbox.hasError ? Text(errorMessage(inbox.error!)) : const Loading())
          : items.isEmpty
          ? Center(child: Text(tr('Aucune notification.')))
          : ListView(
              children: [
                for (final n in items)
                  ListTile(
                    tileColor: n.read ? null : TidousColors.surface,
                    leading: Icon(switch (n.kind) {
                      'follow' => Icons.person_add_alt,
                      'support_reply' => Icons.mail_outline,
                      'comment' => Icons.chat_bubble_outline,
                      'like' => Icons.thumb_up_outlined,
                      'published' => Icons.check_circle_outline,
                      'rejected' || 'removed' => Icons.block,
                      'new_story' => Icons.motion_photos_on_outlined,
                      'live' => Icons.sensors,
                      'renewed' || 'renewal_failed' => Icons.autorenew,
                      'request' || 'quote' || 'request_paid' || 'request_declined' || 'delivered' => Icons.photo_camera_outlined,
                      _ => Icons.movie_outlined,
                    }, color: TidousColors.pink),
                    title: Text(n.text),
                    subtitle: Text(
                      '${n.at.day.toString().padLeft(2, '0')}/${n.at.month.toString().padLeft(2, '0')} à ${n.at.hour}:${n.at.minute.toString().padLeft(2, '0')}',
                      style: const TextStyle(color: TidousColors.muted, fontSize: 12),
                    ),
                    onTap: () => _open(n),
                  ),
              ],
            ),
    );
  }
}
