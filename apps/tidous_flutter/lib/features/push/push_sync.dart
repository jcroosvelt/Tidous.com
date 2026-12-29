import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../app/router/app_router.dart';
import '../../core/i18n/i18n.dart';
import '../../core/network/api_client.dart';
import '../auth/presentation/session_provider.dart';
import '../notifications/data/notifications.dart';
import '../shield/data/shield.dart';
import 'phone_push.dart';

/// Tient le serveur au courant du téléphone à prévenir, et ouvre la bonne page quand un avis est touché.
class PushSync extends ConsumerStatefulWidget {
  const PushSync({super.key, required this.child});
  final Widget child;

  @override
  ConsumerState<PushSync> createState() => _PushSyncState();
}

class _PushSyncState extends ConsumerState<PushSync> {
  final _subscriptions = <StreamSubscription<Object?>>[];

  @override
  void initState() {
    super.initState();
    final push = ref.read(phonePushProvider);
    ref.listenManual(sessionProvider.select((s) => s.value?.id), (_, _) => _register(), fireImmediately: true);
    // La langue et l'icône choisies décident du texte affiché sur le téléphone.
    ref.listenManual(languageProvider, (_, _) => _register());
    ref.listenManual(appIconProvider, (_, _) => _register());
    _subscriptions.add(push.tokenChanges.listen((_) => _register()));
    _subscriptions.add(push.opened.listen(_open));
  }

  Future<void> _register() async {
    if (ref.read(sessionProvider).value == null) return;
    final token = await ref.read(phonePushProvider).token();
    if (token == null || !mounted || ref.read(sessionProvider).value == null) return;
    try {
      await ref.read(apiClientProvider).dio.post<void>('/v1/push', data: {'token': token, 'language': ref.read(languageProvider), 'discreet': ref.read(appIconProvider) != 'tidous'});
    } catch (_) {
      // Réessayé à la prochaine ouverture.
    }
  }

  Future<void> _open(Map<String, dynamic> data) async {
    final kind = data['kind'];
    if (kind is! String || await ref.read(sessionProvider.future) == null || !mounted) return;
    ref.invalidate(inboxProvider);
    ref.read(routerProvider).push(notificationPath(kind, data['actor'] as String?, data['videoId'] as String?));
  }

  @override
  void dispose() {
    for (final subscription in _subscriptions) {
      subscription.cancel();
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => widget.child;
}
