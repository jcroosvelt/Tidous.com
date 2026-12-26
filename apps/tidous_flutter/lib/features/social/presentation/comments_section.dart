import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/network/api_error.dart';
import '../../../core/widgets/ui.dart';
import '../../auth/presentation/session_provider.dart';
import '../data/social.dart';

class CommentsSection extends ConsumerStatefulWidget {
  const CommentsSection(this.videoId, {super.key, this.locked = false});
  final String videoId;
  final bool locked;

  @override
  ConsumerState<CommentsSection> createState() => _CommentsSectionState();
}

class _CommentsSectionState extends ConsumerState<CommentsSection> {
  final _input = TextEditingController();

  @override
  void dispose() {
    _input.dispose();
    super.dispose();
  }

  Future<void> _run(Future<void> Function() action) async {
    try {
      await action();
      ref.invalidate(commentsProvider(widget.videoId));
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(errorMessage(e))));
    }
  }

  void _send() {
    final body = _input.text.trim();
    if (body.isEmpty) return;
    _run(() async {
      await ref.read(socialRepositoryProvider).addComment(widget.videoId, body);
      _input.clear();
    });
  }

  @override
  Widget build(BuildContext context) {
    final signedIn = ref.watch(sessionProvider).value != null;
    final comments = ref.watch(commentsProvider(widget.videoId));
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const SizedBox(height: 20),
        Text('Commentaires${comments.value == null ? '' : ' (${comments.value!.length})'}', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
        const SizedBox(height: 10),
        if (!signedIn)
          TextButton(onPressed: () => context.go('/connexion'), child: const Text('Connectez-vous pour commenter'))
        else if (!widget.locked)
          TextField(
            controller: _input,
            maxLength: 1000,
            minLines: 1,
            maxLines: 4,
            decoration: InputDecoration(
              hintText: 'Ajouter un commentaire',
              counterText: '',
              suffixIcon: IconButton(
                tooltip: 'Envoyer le commentaire',
                icon: const Icon(Icons.send, color: TidousColors.pink),
                onPressed: _send,
              ),
            ),
            onSubmitted: (_) => _send(),
          ),
        ...comments.when(
          loading: () => [const Center(child: CircularProgressIndicator())],
          error: (e, _) => [Text(errorMessage(e))],
          data: (items) => [
            if (items.isEmpty)
              const Padding(
                padding: EdgeInsets.symmetric(vertical: 12),
                child: Text('Aucun commentaire.', style: TextStyle(color: TidousColors.muted)),
              ),
            for (final c in items)
              ListTile(
                contentPadding: EdgeInsets.zero,
                leading: Avatar(c.author, radius: 16),
                title: Text('@${c.author}', style: const TextStyle(fontSize: 13, color: TidousColors.muted)),
                subtitle: Text(c.body, style: const TextStyle(fontSize: 15, color: Colors.white)),
                trailing: c.canDelete
                    ? IconButton(tooltip: 'Supprimer', icon: const Icon(Icons.delete_outline, size: 20), onPressed: () => _run(() => ref.read(socialRepositoryProvider).deleteComment(c.id)))
                    : null,
              ),
          ],
        ),
      ],
    );
  }
}
