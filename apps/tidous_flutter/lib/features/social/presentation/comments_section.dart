import '../../../core/widgets/loading.dart';
import '../../../core/i18n/i18n.dart';

import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/network/api_error.dart';
import '../../../core/widgets/ui.dart';
import '../../auth/presentation/session_provider.dart';
import '../data/social.dart';

const commentReasons = {'minor': 'Concerne une personne mineure', 'harassment': 'Insulte ou harcèlement', 'violence': 'Menace ou violence', 'spam': 'Spam ou arnaque', 'other': 'Autre problème'};

/// Commentaires avec réponses, « j'aime », modification, signalement et blocage.
class CommentsSection extends ConsumerStatefulWidget {
  const CommentsSection(this.videoId, {super.key, this.locked = false, this.owner = false, this.open = false});
  final String videoId;
  final bool locked, owner;

  /// Dans la feuille d'un reel, tous les commentaires sont là d'emblée.
  final bool open;

  @override
  ConsumerState<CommentsSection> createState() => _CommentsSectionState();
}

class _CommentsSectionState extends ConsumerState<CommentsSection> {
  final _input = TextEditingController();
  final _focus = FocusNode();
  String _sort = 'recent';
  Comment? _replyTo, _editing;

  /// Replié, seul le dernier commentaire est montré.
  late bool _expanded = widget.open;

  @override
  void dispose() {
    _input.dispose();
    _focus.dispose();
    super.dispose();
  }

  CommentsKey get _key => (videoId: widget.videoId, sort: _sort);
  SocialRepository get _repository => ref.read(socialRepositoryProvider);

  void _say(String message) {
    if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(message)));
  }

  Future<void> _run(Future<void> Function() action) async {
    try {
      await action();
      ref.invalidate(commentsProvider(_key));
    } catch (e) {
      _say(errorMessage(e));
    }
  }

  void _compose({Comment? replyTo, Comment? editing}) {
    setState(() {
      _replyTo = replyTo;
      _editing = editing;
      _input.text = editing?.body ?? '';
    });
    _focus.requestFocus();
  }

  void _send() {
    final body = _input.text.trim();
    if (body.isEmpty) return;
    final editing = _editing, replyTo = _replyTo;
    if (replyTo != null || editing != null) setState(() => _expanded = true);
    _run(() async {
      editing == null ? await _repository.addComment(widget.videoId, body, parentId: replyTo?.id) : await _repository.editComment(editing.id, body);
      if (mounted) _compose();
    });
  }

  Future<void> _report(Comment c) async {
    final reason = await showModalBottomSheet<String>(
      context: context,
      showDragHandle: true,
      isScrollControlled: true,
      backgroundColor: TidousColors.background,
      builder: (context) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(tr('Signaler ce commentaire'), style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
            for (final MapEntry(:key, :value) in commentReasons.entries) ListTile(title: Text(tr(value)), onTap: () => Navigator.pop(context, key)),
          ],
        ),
      ),
    );
    if (reason == null) return;
    await _run(() async {
      await _repository.reportComment(c.id, reason);
      _say(tr('Signalement envoyé. Merci.'));
    });
  }

  Future<void> _option(String option, Comment c) async {
    switch (option) {
      case 'copy':
        await Clipboard.setData(ClipboardData(text: c.body));
        _say(tr('Commentaire copié.'));
      case 'edit':
        _compose(editing: c);
      case 'delete':
        await _run(() => _repository.deleteComment(c.id));
      case 'report':
        await _report(c);
      case 'block':
        await _run(() => _repository.block(c.authorId));
        _say(tr('@{0} est bloqué : vous ne verrez plus ses messages.', [c.author]));
    }
  }

  Comment? _latest(List<Comment> items) {
    Comment? last;
    for (final c in items) {
      if (c.parentId == null && (last == null || c.createdAt.isAfter(last.createdAt))) last = c;
    }
    return last;
  }

  Widget _tile(Comment c, bool signedIn) => Padding(
    padding: EdgeInsets.only(left: c.parentId == null ? 0 : 42, bottom: 10),
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Avatar(c.author, username: c.author, radius: c.parentId == null ? 16 : 12),
        const SizedBox(width: 10),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('@${c.author}${c.edited ? ' • modifié' : ''}', style: const TextStyle(fontSize: 12, color: TidousColors.muted)),
              Text(c.body, style: const TextStyle(fontSize: 15, color: Colors.white)),
              Row(
                children: [
                  TextButton.icon(
                    style: TextButton.styleFrom(minimumSize: const Size(0, 30), padding: const EdgeInsets.only(right: 10), foregroundColor: c.liked ? TidousColors.pink : TidousColors.muted),
                    onPressed: signedIn ? () => _run(() => _repository.likeComment(c.id, !c.liked)) : null,
                    icon: Icon(c.liked ? Icons.favorite : Icons.favorite_border, size: 16, semanticLabel: tr('Aimer le commentaire')),
                    label: Text('${c.likes}'),
                  ),
                  if (signedIn && !widget.locked)
                    TextButton(
                      style: TextButton.styleFrom(minimumSize: const Size(0, 30), foregroundColor: TidousColors.muted),
                      onPressed: () => _compose(replyTo: c),
                      child: Text(tr('Répondre')),
                    ),
                ],
              ),
            ],
          ),
        ),
        PopupMenuButton<String>(
          tooltip: tr('Options du commentaire'),
          icon: const Icon(Icons.more_vert, size: 20),
          onSelected: (option) => _option(option, c),
          itemBuilder: (_) => [
            PopupMenuItem(value: 'copy', child: Text(tr('Copier'))),
            if (c.mine) PopupMenuItem(value: 'edit', child: Text(tr('Modifier'))),
            if (c.canDelete) PopupMenuItem(value: 'delete', child: Text(tr('Supprimer'))),
            if (signedIn && !c.mine) PopupMenuItem(value: 'report', child: Text(tr('Signaler'))),
            if (signedIn && !c.mine) PopupMenuItem(value: 'block', child: Text(tr('Bloquer @{0}', [c.author]))),
          ],
        ),
      ],
    ),
  );

  @override
  Widget build(BuildContext context) {
    final signedIn = ref.watch(sessionProvider).value != null;
    final comments = ref.watch(commentsProvider(_key));
    final data = comments.value;
    final enabled = data?.enabled ?? true;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const SizedBox(height: 20),
        Row(
          children: [
            Expanded(
              child: Text('${tr('Commentaires')}${data == null ? '' : ' (${data.total})'}', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
            ),
            PopupMenuButton<String>(
              tooltip: tr('Options des commentaires'),
              icon: const Icon(Icons.tune),
              onSelected: (option) async {
                if (option != 'toggle') {
                  return setState(() {
                    _sort = option;
                    _expanded = true;
                  });
                }
                await _run(() => _repository.enableComments(widget.videoId, !enabled));
              },
              itemBuilder: (_) => [
                CheckedPopupMenuItem(value: 'recent', checked: _sort == 'recent', child: Text(tr('Les plus récents'))),
                CheckedPopupMenuItem(value: 'top', checked: _sort == 'top', child: Text(tr('Les plus aimés'))),
                if (widget.owner) PopupMenuItem(value: 'toggle', child: Text(enabled ? tr('Fermer les commentaires') : tr('Ouvrir les commentaires'))),
              ],
            ),
          ],
        ),
        if (_replyTo != null || _editing != null)
          InputChip(label: Text(_editing != null ? tr('Modification de votre commentaire') : tr('Réponse à @{0}', [_replyTo!.author])), onDeleted: _compose, deleteButtonTooltipMessage: tr('Annuler')),
        if (!enabled)
          Padding(
            padding: EdgeInsets.symmetric(vertical: 8),
            child: Text(tr('Les commentaires sont fermés.'), style: TextStyle(color: TidousColors.muted)),
          ),
        if (!signedIn)
          TextButton(onPressed: () => context.go('/connexion'), child: Text(tr('Connectez-vous pour commenter')))
        else if (!widget.locked && (enabled || _editing != null))
          TextField(
            controller: _input,
            focusNode: _focus,
            maxLength: 1000,
            minLines: 1,
            maxLines: 4,
            decoration: InputDecoration(
              hintText: tr('Ajouter un commentaire'),
              counterText: '',
              suffixIcon: IconButton(
                tooltip: tr('Envoyer le commentaire'),
                icon: const Icon(Icons.send, color: TidousColors.pink),
                onPressed: _send,
              ),
            ),
            onSubmitted: (_) => _send(),
          ),
        const SizedBox(height: 10),
        ...comments.when(
          skipLoadingOnReload: true,
          loading: () => [const Center(child: Loading())],
          error: (e, _) => [Text(errorMessage(e))],
          data: (data) => [
            if (data.items.isEmpty && enabled)
              Padding(
                padding: EdgeInsets.symmetric(vertical: 12),
                child: Text(tr('Aucun commentaire.'), style: TextStyle(color: TidousColors.muted)),
              ),
            // Chaque commentaire est suivi de ses réponses, les plus anciennes d'abord.
            if (_expanded)
              for (final top in data.items.where((c) => c.parentId == null)) ...[
                _tile(top, signedIn),
                for (final reply in data.items.reversed.where((c) => c.parentId == top.id)) _tile(reply, signedIn),
              ]
            else if (_latest(data.items) case final last?)
              _tile(last, signedIn),
            if (_expanded && data.more) TextButton(onPressed: () => ref.read(commentsLimitProvider(widget.videoId).notifier).more(), child: Text(tr('Voir plus de commentaires'))),
            if (data.items.length > 1 && !widget.open) TextButton(onPressed: () => setState(() => _expanded = !_expanded), child: Text(_expanded ? tr('Voir moins') : tr('Voir plus'))),
          ],
        ),
      ],
    );
  }
}
