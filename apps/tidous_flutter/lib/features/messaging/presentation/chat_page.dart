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
import '../../../core/widgets/reel_icon.dart';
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

  Widget _meta(Message m) => Row(
    mainAxisSize: MainAxisSize.min,
    spacing: 3,
    children: [
      Text('${m.at.hour}:${m.at.minute.toString().padLeft(2, '0')}', style: const TextStyle(fontSize: 10.5, color: Color(0xB3FFFFFF))),
      if (m.mine) Icon(m.read ? Icons.done_all : Icons.done, size: 14, color: const Color(0xB3FFFFFF), semanticLabel: m.read ? tr('Lu') : tr('Envoyé')),
    ],
  );

  Widget _bubble(Message m, double maxWidth) {
    final content = m.content;
    if (content?.type == 'sticker') {
      return Column(crossAxisAlignment: m.mine ? CrossAxisAlignment.end : CrossAxisAlignment.start, spacing: 3, children: [Sticker(content!.sticker!), _meta(m)]);
    }
    const round = Radius.circular(22), tail = Radius.circular(6);
    final audio = content?.type == 'audio';
    final body = Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.end,
      spacing: 3,
      children: [
        if (audio)
          AudioBubble(widget.id, content!, mine: m.mine, key: ValueKey(content.audioId))
        else
          Align(
            alignment: Alignment.centerLeft,
            widthFactor: 1,
            child: Text(
              content == null ? tr('Illisible sur cet appareil') : maskLinks(content.text),
              style: TextStyle(color: Colors.white, fontSize: 14.5, fontStyle: content == null ? FontStyle.italic : null),
            ),
          ),
        _meta(m),
      ],
    );
    return ConstrainedBox(
      constraints: BoxConstraints(maxWidth: maxWidth),
      child: Container(
        width: audio ? 270 : null,
        padding: const EdgeInsets.fromLTRB(14, 10, 14, 7),
        decoration: BoxDecoration(
          color: m.mine ? TidousColors.pinkDeep : const Color(0xFF221D3C),
          borderRadius: BorderRadius.only(topLeft: round, topRight: round, bottomLeft: m.mine ? round : tail, bottomRight: m.mine ? tail : round),
        ),
        child: audio ? body : IntrinsicWidth(child: body),
      ),
    );
  }

  String _day(DateTime at) {
    final now = DateTime.now();
    final days = DateTime.utc(now.year, now.month, now.day).difference(DateTime.utc(at.year, at.month, at.day)).inDays;
    if (days <= 0) return tr('Aujourd’hui');
    if (days == 1) return tr('Hier');
    return MaterialLocalizations.of(context).formatMediumDate(at);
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
        backgroundColor: TidousColors.surface,
        toolbarHeight: 68,
        leading: IconButton(tooltip: tr('Retour'), icon: const ReelIcon(ReelGlyph.back, size: 26, shadow: false), onPressed: () => context.canPop() ? context.pop() : context.go('/messages')),
        titleSpacing: 0,
        title: thread == null
            ? null
            : InkWell(
                onTap: () => context.push('/c/${thread.username}'),
                child: Row(
                  children: [
                    Avatar(thread.displayName, username: thread.username, radius: 20),
                    const SizedBox(width: 11),
                    Flexible(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text('@${thread.username}', overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
                          Row(
                            mainAxisSize: MainAxisSize.min,
                            spacing: 4,
                            children: [
                              const ReelIcon(ReelGlyph.lock, size: 11, shadow: false, color: TidousColors.muted),
                              Text(tr('Chiffré'), style: const TextStyle(fontSize: 11.5, color: TidousColors.muted)),
                            ],
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
        actions: [
          if (thread != null && (ref.watch(modulesProvider).value?.video ?? false))
            IconButton(tooltip: tr('Appel vidéo'), icon: const ReelIcon(ReelGlyph.video, size: 27, shadow: false), onPressed: () => startCall(context, ref, thread.username)),
          if (thread != null)
            PopupMenuButton<String>(
              tooltip: tr('Options'),
              icon: const ReelIcon(ReelGlyph.dots, size: 23, shadow: false),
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
                  Expanded(
                    child: Stack(
                      children: [
                        // La silhouette du vrai logo, très pâle, derrière la conversation.
                        Center(
                          child: ExcludeSemantics(
                            child: Opacity(opacity: .05, child: Image.asset('assets/images/silhouette.webp', height: 430, fit: BoxFit.contain)),
                          ),
                        ),
                        LayoutBuilder(
                          builder: (context, box) => ListView(
                            reverse: true,
                            padding: const EdgeInsets.all(12),
                            children: [
                              for (var i = thread.items.length - 1; i >= 0; i--) ...[
                                Padding(
                                  padding: const EdgeInsets.only(bottom: 9),
                                  child: Align(
                                    alignment: thread.items[i].mine ? Alignment.centerRight : Alignment.centerLeft,
                                    child: thread.items[i].mine
                                        ? _bubble(thread.items[i], box.maxWidth * .8)
                                        : GestureDetector(
                                            onLongPress: () => _report(thread.items[i]),
                                            onSecondaryTap: () => _report(thread.items[i]),
                                            child: _bubble(thread.items[i], box.maxWidth * .8),
                                          ),
                                  ),
                                ),
                                // La liste est inversée : le jour s'affiche au-dessus de son premier message.
                                if (i == 0 || _day(thread.items[i - 1].at) != _day(thread.items[i].at))
                                  Center(
                                    child: Container(
                                      margin: const EdgeInsets.only(bottom: 9),
                                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
                                      decoration: BoxDecoration(color: TidousColors.surface, borderRadius: BorderRadius.circular(20)),
                                      child: Text(_day(thread.items[i].at), style: const TextStyle(fontSize: 11.5, color: TidousColors.muted)),
                                    ),
                                  ),
                              ],
                              if (thread.more) TextButton(onPressed: () => ref.read(threadLimitProvider(widget.id).notifier).more(), child: Text(tr('Voir les messages précédents'))),
                            ],
                          ),
                        ),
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
                      onAudio: (bytes, mime, seconds, wave) => _deliver((thread, me) => ref.read(messagingRepositoryProvider).sendAudio(widget.id, thread, me, bytes, mime: mime, seconds: seconds, wave: wave)),
                    ),
                ],
              ),
      ),
    );
  }
}
