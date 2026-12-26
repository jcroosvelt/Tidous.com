import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/network/api_error.dart';
import '../../../core/widgets/ui.dart';
import '../../auth/presentation/session_provider.dart';
import '../data/e2ee.dart';
import '../data/messaging.dart';

class ChatPage extends ConsumerStatefulWidget {
  const ChatPage({super.key, required this.id});
  final String id;

  @override
  ConsumerState<ChatPage> createState() => _ChatPageState();
}

class _ChatPageState extends ConsumerState<ChatPage> {
  final _input = TextEditingController();
  late final Timer _poll;
  bool _sending = false;

  @override
  void initState() {
    super.initState();
    // Interrogation régulière en attendant la connexion temps réel (WebSocket).
    _poll = Timer.periodic(const Duration(seconds: 3), (_) => ref.invalidate(threadProvider(widget.id)));
  }

  @override
  void dispose() {
    _poll.cancel();
    _input.dispose();
    super.dispose();
  }

  Future<void> _run(Future<void> Function() action) async {
    try {
      await action();
      ref.invalidate(threadProvider(widget.id));
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(errorMessage(e))));
    }
  }

  Future<void> _send() async {
    final text = _input.text.trim();
    if (text.isEmpty || _sending) return;
    _sending = true;
    final thread = ref.read(threadProvider(widget.id)).value;
    final me = ref.read(sessionProvider).value;
    if (thread != null && me != null) {
      await _run(() async {
        try {
          await ref.read(messagingRepositoryProvider).send(widget.id, thread, me.id, text);
          _input.clear();
        } on RecipientNotReady {
          if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('${thread.displayName} doit d’abord rouvrir Tidous pour recevoir des messages chiffrés.')));
        }
      });
    }
    _sending = false;
  }

  Future<void> _showCode(Thread thread) async {
    final code = await safetyCode(thread.devices);
    if (!mounted) return;
    await showDialog<void>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Code de sécurité'),
        content: Text(
          '$code\n\nComparez ce code avec ${thread.displayName}, de vive voix. S’il est identique, personne ne s’est glissé entre vous. Il change quand l’un de vous utilise un nouvel appareil.',
        ),
        actions: [TextButton(onPressed: () => Navigator.pop(context), child: const Text('Fermer'))],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final loaded = ref.watch(threadProvider(widget.id));
    final thread = loaded.value;
    return Scaffold(
      appBar: AppBar(
        leading: IconButton(tooltip: 'Retour', icon: const Icon(Icons.arrow_back), onPressed: () => context.canPop() ? context.pop() : context.go('/messages')),
        titleSpacing: 0,
        title: thread == null
            ? null
            : InkWell(
                onTap: () => context.push('/c/${thread.username}'),
                child: Row(
                  children: [
                    Avatar(thread.displayName),
                    const SizedBox(width: 10),
                    Flexible(
                      child: Text(thread.displayName, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 16)),
                    ),
                  ],
                ),
              ),
        actions: [
          IconButton(tooltip: 'Appel audio', icon: const Icon(Icons.call), onPressed: () => notAvailable(context)),
          IconButton(tooltip: 'Appel vidéo', icon: const Icon(Icons.videocam), onPressed: () => notAvailable(context)),
          if (thread != null)
            PopupMenuButton<String>(
              tooltip: 'Options',
              onSelected: (option) => option == 'code' ? _showCode(thread) : _run(() => ref.read(messagingRepositoryProvider).block(thread.userId, option == 'block')),
              itemBuilder: (_) => [
                const PopupMenuItem(value: 'code', child: Text('Code de sécurité')),
                PopupMenuItem(value: thread.iBlocked ? 'unblock' : 'block', child: Text(thread.iBlocked ? 'Débloquer' : 'Bloquer')),
              ],
            ),
        ],
      ),
      body: thread == null
          ? Center(child: loaded.hasError ? Text(errorMessage(loaded.error!)) : const CircularProgressIndicator())
          : Column(
              children: [
                const Padding(
                  padding: EdgeInsets.symmetric(horizontal: 16, vertical: 6),
                  child: Text(
                    '🔒 Messages chiffrés de bout en bout : Tidous ne peut pas les lire.',
                    textAlign: TextAlign.center,
                    style: TextStyle(fontSize: 11, color: TidousColors.muted),
                  ),
                ),
                Expanded(
                  child: ListView(
                    reverse: true,
                    padding: const EdgeInsets.all(14),
                    children: [
                      for (final m in thread.items.reversed)
                        Padding(
                          padding: const EdgeInsets.only(bottom: 12),
                          child: Row(
                            mainAxisAlignment: m.mine ? MainAxisAlignment.end : MainAxisAlignment.start,
                            crossAxisAlignment: CrossAxisAlignment.end,
                            children: [
                              if (!m.mine) ...[Avatar(thread.displayName, radius: 14), const SizedBox(width: 8)],
                              Flexible(
                                child: Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                                  decoration: BoxDecoration(color: m.mine ? TidousColors.purple : TidousColors.surface, borderRadius: BorderRadius.circular(18)),
                                  child: Text(
                                    m.body ?? '🔒 Illisible sur cet appareil',
                                    style: TextStyle(color: Colors.white, fontStyle: m.body == null ? FontStyle.italic : null),
                                  ),
                                ),
                              ),
                              const SizedBox(width: 6),
                              Text('${m.at.hour}:${m.at.minute.toString().padLeft(2, '0')}', style: const TextStyle(fontSize: 10, color: TidousColors.muted)),
                              if (m.mine) Icon(m.read ? Icons.done_all : Icons.done, size: 14, color: m.read ? const Color(0xFF2F9BFF) : TidousColors.muted),
                            ],
                          ),
                        ),
                    ],
                  ),
                ),
                if (thread.blocked)
                  const Padding(
                    padding: EdgeInsets.all(16),
                    child: Text('Vous ne pouvez plus vous écrire.', style: TextStyle(color: TidousColors.muted)),
                  )
                else if (!thread.canWrite)
                  Padding(
                    padding: const EdgeInsets.all(16),
                    child: Column(
                      children: [
                        Text(
                          'Seuls les abonnés de ${thread.displayName} peuvent lui écrire.',
                          textAlign: TextAlign.center,
                          style: const TextStyle(color: TidousColors.muted),
                        ),
                        TextButton(onPressed: () => context.push('/c/${thread.username}'), child: const Text('Voir sa chaîne')),
                      ],
                    ),
                  )
                else
                  SafeArea(
                    top: false,
                    child: Padding(
                      padding: const EdgeInsets.all(10),
                      child: Row(
                        spacing: 8,
                        children: [
                          Expanded(
                            child: TextField(
                              controller: _input,
                              maxLength: 1000,
                              onSubmitted: (_) => _send(),
                              decoration: const InputDecoration(hintText: 'Écrire un message…', isDense: true, counterText: ''),
                            ),
                          ),
                          IconButton.filled(
                            tooltip: 'Envoyer',
                            onPressed: _send,
                            icon: const Icon(Icons.send, color: Colors.white),
                          ),
                        ],
                      ),
                    ),
                  ),
              ],
            ),
    );
  }
}
