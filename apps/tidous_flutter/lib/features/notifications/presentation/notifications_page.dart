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
  const NotificationsPage({super.key, this.category});

  /// « follows », « likes », « comments » ou « others » ; null : tout.
  final String? category;

  @override
  ConsumerState<NotificationsPage> createState() => _NotificationsPageState();
}

class _NotificationsPageState extends ConsumerState<NotificationsPage> {
  /// La première liste reçue est gardée pour que les nouveautés restent marquées à l'écran.
  ({List<AppNotification> items, bool more})? _shown;

  void _open(AppNotification n) => context.push(notificationPath(n.kind, n.actor, n.videoId));

  /// Ajoute les plus anciens sans toucher à ceux déjà affichés (et à leur marque de nouveauté).
  Future<void> _older() async {
    final shown = _shown;
    if (shown == null || shown.items.isEmpty) return;
    try {
      final older = await olderNotifications(ref.read(apiClientProvider), shown.items, widget.category);
      if (mounted) setState(() => _shown = (items: [...shown.items, ...older.items], more: older.more));
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(errorMessage(e))));
    }
  }

  @override
  Widget build(BuildContext context) {
    final category = widget.category;
    final AsyncValue<({List<AppNotification> items, bool more})> inbox = category == null
        ? ref.watch(inboxProvider).whenData((i) => (items: i.items, more: i.more))
        : ref.watch(categoryProvider(category));
    if (_shown == null && inbox.value != null) {
      _shown = inbox.value;
      // Ouvrir la page vaut lecture.
      if (_shown!.items.any((n) => !n.read)) {
        ref.read(apiClientProvider).dio.post<void>('/v1/notifications/read', queryParameters: {'category': ?category}).ignore();
      }
    }
    final items = _shown?.items;
    return Scaffold(
      appBar: AppBar(
        leading: IconButton(tooltip: tr('Retour'), icon: const Icon(Icons.arrow_back), onPressed: () => context.canPop() ? context.pop() : context.go('/')),
        title: Text(switch (category) {
          'follows' => tr('Abonnés'),
          'likes' => '${tr('j’aime')[0].toUpperCase()}${tr('j’aime').substring(1)}',
          'comments' => tr('Commentaires'),
          'others' => tr('Autres'),
          _ => tr('Notifications'),
        }),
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
                      'like' => Icons.favorite_border,
                      'published' => Icons.check_circle_outline,
                      'rejected' || 'removed' => Icons.block,
                      'new_story' => Icons.motion_photos_on_outlined,
                      'live' => Icons.sensors,
                      'renewed' || 'renewal_failed' || 'expiring' => Icons.autorenew,
                      'server_error' => Icons.info_outline,
                      'app_update' => Icons.download,
                      'request' || 'quote' || 'request_paid' || 'request_declined' || 'delivered' => Icons.photo_camera_outlined,
                      _ => Icons.movie_outlined,
                    }, color: TidousColors.pink),
                    title: Text(n.text),
                    subtitle: Text(
                      '${n.at.day.toString().padLeft(2, '0')}/${n.at.month.toString().padLeft(2, '0')} à ${n.at.hour}:${n.at.minute.toString().padLeft(2, '0')}',
                      style: const TextStyle(color: TidousColors.muted, fontSize: 12),
                    ),
                    trailing: n.kind == 'app_update' ? FilledButton(onPressed: () => _open(n), child: Text(tr('Télécharger'))) : null,
                    onTap: () => _open(n),
                  ),
                if (_shown!.more) TextButton(onPressed: _older, child: Text(tr('Voir les notifications précédentes'))),
              ],
            ),
    );
  }
}
