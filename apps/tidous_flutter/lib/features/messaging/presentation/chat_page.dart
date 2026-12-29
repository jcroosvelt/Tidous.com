import '../../../core/widgets/loading.dart';
import '../../../core/i18n/i18n.dart';

import '../../communication/data/communication.dart';
import '../../communication/ui/call_page.dart';

import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/network/api_error.dart';
import '../../../core/widgets/ui.dart';
import '../../auth/presentation/session_provider.dart';
import '../../social/presentation/comments_section.dart';
import '../data/content.dart';
import '../data/e2ee.dart';
import '../data/messaging.dart';
import 'audio_bubble.dart';
import 'composer.dart';
import 'key_gate.dart';
import 'stickers.dart';

class ChatPage extends ConsumerStatefulWidget {
  const ChatPage({super.key, required this.id});
  final String id;

  @override
  ConsumerState<ChatPage> createState() => _ChatPageState();
}

class _ChatPageState extends ConsumerState<ChatPage> {
  late final Timer _poll;

  @override
  void initState() {
    super.initState();
    // Filet de sécurité : la connexion temps réel annonce les nouveaux messages.
    _poll = Timer.periodic(const Duration(seconds: 20), (_) => ref.invalidate(threadProvider(widget.id)));
  }

  @override
  void dispose() {
    _poll.cancel();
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

  /// Envoie et rend vrai si le message est parti.
  Future<bool> _deliver(Future<void> Function(Thread thread, String me) send) async {
    final thread = ref.read(threadProvider(widget.id)).value;
    final me = ref.read(sessionProvider).value;
    if (thread == null || me == null) return false;
    var sent = false;
    await _run(() async {
      try {
        await send(thread, me.id);
        sent = true;
      } on RecipientNotReady {
        if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(tr('{0} doit d’abord rouvrir Tidous pour recevoir des messages chiffrés.', [thread.displayName]))));
      }
    });
    return sent;
  }

  /// Signaler joint le texte déchiffré : la personne le sait avant d'envoyer.
  Future<void> _report(Message m) async {
    final content = m.content;
    final excerpt = switch (content?.type) {
      null => '',
      'sticker' => '[sticker ${content!.sticker}]',
      'audio' => '[message vocal]',
      _ => content!.text,
    };
    final reason = await showModalBottomSheet<String>(
      context: context,
      backgroundColor: TidousColors.surface,
      builder: (context) => SafeArea(
        child: ListView(
          shrinkWrap: true,
          children: [
            Padding(
              padding: const EdgeInsets.all(16),
              child: Text(tr('Signaler ce message. Son texte sera envoyé à l’équipe, qui pourra le lire.'), style: const TextStyle(color: TidousColors.muted)),
            ),
            for (final MapEntry(:key, :value) in commentReasons.entries) ListTile(title: Text(tr(value)), onTap: () => Navigator.pop(context, key)),
          ],
        ),
      ),
    );
    if (reason == null || !mounted) return;
    try {
      await ref.read(messagingRepositoryProvider).report(widget.id, m.id, reason, excerpt.length > 2000 ? excerpt.substring(0, 2000) : excerpt);
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(tr('Signalement envoyé. Merci.'))));
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(errorMessage(e))));
    }
  }

  Widget _bubble(Message m) {
    final content = m.content;
    if (content?.type == 'sticker') return Sticker(content!.sticker!);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
      decoration: BoxDecoration(color: m.mine ? TidousColors.purple : TidousColors.surface, borderRadius: BorderRadius.circular(18)),
      child: content?.type == 'audio'
          ? AudioBubble(widget.id, content!, key: ValueKey(content.audioId))
          : Text(
              content == null ? tr('Illisible sur cet appareil') : maskLinks(content.text),
              style: TextStyle(color: Colors.white, fontStyle: content == null ? FontStyle.italic : null),
            ),
    );
  }

  Future<void> _showCode(Thread thread) async {
    final code = await safetyCode(thread.devices);
    if (!mounted) return;
    await showDialog<void>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(tr('Code de sécurité')),
        content: Text(
          tr('{0}\n\nComparez ce code avec {1}, de vive voix. S’il est identique, personne ne s’est glissé entre vous. Il change quand l’un de vous utilise un nouvel appareil.', [
            code,
            thread.displayName,
          ]),
        ),
        actions: [TextButton(onPressed: () => Navigator.pop(context), child: Text(tr('Fermer')))],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final loaded = ref.watch(threadProvider(widget.id));
    final thread = loaded.value;
    return Scaffold(
      appBar: AppBar(
        leading: IconButton(tooltip: tr('Retour'), icon: const Icon(Icons.arrow_back), onPressed: () => context.canPop() ? context.pop() : context.go('/messages')),
        titleSpacing: 0,
        title: thread == null
            ? null
            : InkWell(
                onTap: () => context.push('/c/${thread.username}'),
                child: Row(
                  children: [
                    Avatar(thread.displayName, username: thread.username),
                    const SizedBox(width: 10),
                    Flexible(
                      child: Text(thread.displayName, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 16)),
                    ),
                  ],
                ),
              ),
        actions: [
          if (thread != null && (ref.watch(modulesProvider).value?.video ?? false))
            IconButton(tooltip: tr('Appel vidéo'), icon: const Icon(Icons.videocam), onPressed: () => startCall(context, ref, thread.username)),
          if (thread != null)
            PopupMenuButton<String>(
              tooltip: tr('Options'),
              onSelected: (option) => option == 'code' ? _showCode(thread) : _run(() => ref.read(messagingRepositoryProvider).block(thread.userId, option == 'block')),
              itemBuilder: (_) => [
                PopupMenuItem(value: 'code', child: Text(tr('Code de sécurité'))),
                PopupMenuItem(value: thread.iBlocked ? 'unblock' : 'block', child: Text(thread.iBlocked ? tr('Débloquer') : tr('Bloquer'))),
              ],
            ),
        ],
      ),
      body: KeyGate(
        child: thread == null
            ? Center(child: loaded.hasError ? Text(errorMessage(loaded.error!)) : const Loading())
            : Column(
                children: [
                  Padding(
                    padding: EdgeInsets.symmetric(horizontal: 16, vertical: 6),
                    child: Text(
                      tr('Messages chiffrés de bout en bout : Tidous ne peut pas les lire.'),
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
                                if (!m.mine) ...[Avatar(thread.displayName, username: thread.username, radius: 14), const SizedBox(width: 8)],
                                Flexible(
                                  child: m.mine ? _bubble(m) : GestureDetector(onLongPress: () => _report(m), onSecondaryTap: () => _report(m), child: _bubble(m)),
                                ),
                                const SizedBox(width: 6),
                                Text('${m.at.hour}:${m.at.minute.toString().padLeft(2, '0')}', style: const TextStyle(fontSize: 10, color: TidousColors.muted)),
                                if (m.mine) Icon(m.read ? Icons.done_all : Icons.done, size: 14, color: m.read ? const Color(0xFF2F9BFF) : TidousColors.muted),
                              ],
                            ),
                          ),
                        // La liste est inversée : le dernier élément s'affiche tout en haut.
                        if (thread.more) TextButton(onPressed: () => ref.read(threadLimitProvider(widget.id).notifier).more(), child: Text(tr('Voir les messages précédents'))),
                      ],
                    ),
                  ),
                  if (thread.blocked)
                    Padding(
                      padding: EdgeInsets.all(16),
                      child: Text(tr('Vous ne pouvez plus vous écrire.'), style: TextStyle(color: TidousColors.muted)),
                    )
                  else if (thread.gone)
                    Padding(
                      padding: const EdgeInsets.all(16),
                      child: Text(tr('Ce compte n’est plus disponible.'), style: const TextStyle(color: TidousColors.muted)),
                    )
                  else if (!thread.canWrite)
                    Padding(
                      padding: const EdgeInsets.all(16),
                      child: Column(
                        children: [
                          Text(
                            tr('Seuls les abonnés de {0} peuvent lui écrire.', [thread.displayName]),
                            textAlign: TextAlign.center,
                            style: const TextStyle(color: TidousColors.muted),
                          ),
                          TextButton(onPressed: () => context.push('/c/${thread.username}'), child: Text(tr('Voir sa chaîne'))),
                        ],
                      ),
                    )
                  else
                    Composer(
                      onSend: (content) => _deliver((thread, me) => ref.read(messagingRepositoryProvider).send(widget.id, thread, me, content)),
                      onAudio: (bytes, mime, seconds) => _deliver((thread, me) => ref.read(messagingRepositoryProvider).sendAudio(widget.id, thread, me, bytes, mime: mime, seconds: seconds)),
                    ),
                ],
              ),
      ),
    );
  }
}
