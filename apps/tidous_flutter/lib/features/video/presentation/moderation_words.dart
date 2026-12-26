import '../../../core/i18n/i18n.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/network/api_error.dart';
import '../data/video_repository.dart';

final moderationWordsProvider = FutureProvider.autoDispose((ref) => ref.watch(videoRepositoryProvider).moderationWords());

/// La liste des mots qui retiennent une publication, modifiable par l'administration.
class ModerationWords extends ConsumerStatefulWidget {
  const ModerationWords({super.key});

  @override
  ConsumerState<ModerationWords> createState() => _ModerationWordsState();
}

class _ModerationWordsState extends ConsumerState<ModerationWords> {
  final _word = TextEditingController();

  @override
  void dispose() {
    _word.dispose();
    super.dispose();
  }

  Future<void> _run(Future<void> Function() action) async {
    try {
      await action();
      ref.invalidate(moderationWordsProvider);
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(errorMessage(e))));
    }
  }

  void _add() {
    final word = _word.text.trim();
    if (word.length < 2) return;
    _word.clear();
    _run(() => ref.read(videoRepositoryProvider).addModerationWord(word));
  }

  @override
  Widget build(BuildContext context) {
    final words = ref.watch(moderationWordsProvider).value ?? const <String>[];
    return ExpansionTile(
      tilePadding: EdgeInsets.zero,
      title: Text(tr('Mots surveillés'), style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
      subtitle: Text(tr('Un de ces mots dans un titre ou une légende signale la publication.')),
      children: [
        TextField(
          controller: _word,
          maxLength: 40,
          onSubmitted: (_) => _add(),
          decoration: InputDecoration(
            labelText: tr('Ajouter un mot'),
            suffixIcon: IconButton(tooltip: tr('Ajouter le mot'), icon: const Icon(Icons.add), onPressed: _add),
          ),
        ),
        Wrap(
          spacing: 6,
          runSpacing: 6,
          children: [
            for (final word in words)
              InputChip(label: Text(word), deleteButtonTooltipMessage: tr('Retirer {0}', [word]), onDeleted: () => _run(() => ref.read(videoRepositoryProvider).removeModerationWord(word))),
          ],
        ),
      ],
    );
  }
}
