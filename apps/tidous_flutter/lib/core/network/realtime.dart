import 'dart:async';
import 'dart:convert';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:web_socket_channel/web_socket_channel.dart';

import '../../features/auth/presentation/session_provider.dart';
import '../../features/messaging/data/messaging.dart';
import '../../features/notifications/data/notifications.dart';
import '../../features/requests/data/requests.dart';
import '../config/app_config.dart';
import 'api_client.dart';

/// Écoute le serveur et relit ce qui a changé. Aucun contenu ne passe par cette connexion.
/// Coupée, l'application continue d'interroger à intervalles espacés.
class RealtimeSync extends ConsumerStatefulWidget {
  const RealtimeSync({super.key, required this.child});
  final Widget child;

  @override
  ConsumerState<RealtimeSync> createState() => _RealtimeSyncState();
}

class _RealtimeSyncState extends ConsumerState<RealtimeSync> {
  WebSocketChannel? _channel;
  Timer? _retry;
  int _failures = 0, _generation = 0;
  String? _user;

  @override
  void initState() {
    super.initState();
    ref.listenManual(sessionProvider, (_, next) {
      final user = next.value?.id;
      if (user == _user) return;
      _user = user;
      _close();
      if (user != null) _connect();
    }, fireImmediately: true);
  }

  void _close() {
    _generation++;
    _retry?.cancel();
    _channel?.sink.close();
    _channel = null;
  }

  void _connect() {
    final generation = _generation;
    final api = ref.read(apiClientProvider);
    final token = api.accessToken;
    if (token == null) return _later();
    final channel = _channel = WebSocketChannel.connect(Uri.parse('${realtimeUrl.replaceFirst('http', 'ws')}/v1/realtime'));
    channel.ready.then((_) {
      if (generation == _generation) channel.sink.add(jsonEncode({'token': token}));
    }, onError: (_) {});
    channel.stream.listen(
      (data) {
        if (generation == _generation) _on(jsonDecode(data as String) as Map<String, dynamic>);
      },
      onError: (_) {},
      onDone: () async {
        if (generation != _generation) return;
        // Jeton périmé : on le renouvelle avant de revenir.
        if (channel.closeCode == 4001) {
          try {
            await api.restore();
          } catch (_) {
            // Hors ligne : on réessaie plus tard.
          }
        }
        if (mounted && generation == _generation) _later();
      },
    );
  }

  void _later() {
    final seconds = 1 << (_failures < 5 ? _failures : 5);
    _failures++;
    _retry = Timer(Duration(seconds: seconds), _connect);
  }

  void _on(Map<String, dynamic> event) {
    switch (event['type']) {
      case 'ready':
        _failures = 0;
        // Ce qui est arrivé pendant la coupure.
        ref.invalidate(inboxProvider);
        ref.invalidate(conversationsProvider);
      case 'message':
        ref.invalidate(threadProvider(event['conversation'] as String));
        ref.invalidate(conversationsProvider);
        ref.invalidate(inboxProvider);
      case 'notification':
        ref.invalidate(inboxProvider);
        ref.invalidate(requestsProvider);
    }
  }

  @override
  void dispose() {
    _close();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => widget.child;
}
