import '../../../core/widgets/loading.dart';
import '../../../core/i18n/i18n.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/network/api_error.dart';
import '../data/video_repository.dart';
import 'video_tile.dart';

/// Vidéos par ligne : 2 sur téléphone, 4 sur tablette, 6 sur ordinateur.
int suggestionColumns(double width) => width < 600
    ? 2
    : width < 1024
    ? 4
    : 6;

/// Autres vidéos sous le lecteur : douze (des lignes complètes sur chaque écran), puis douze de plus à la demande.
class Suggestions extends ConsumerStatefulWidget {
  const Suggestions(this.current, {super.key});
  final String current;

  @override
  ConsumerState<Suggestions> createState() => _SuggestionsState();
}

class _SuggestionsState extends ConsumerState<Suggestions> {
  static const _step = 12;
  final _videos = <Video>[];
  String? _next;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _busy = true);
    try {
      // Une de plus la première fois : la vidéo regardée est écartée.
      final page = await ref.read(videoRepositoryProvider).page(_videos.isEmpty ? _step + 1 : _step, _next);
      _videos.addAll(page.items.where((v) => v.id != widget.current));
      _next = page.next;
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(errorMessage(e))));
    }
    if (mounted) setState(() => _busy = false);
  }

  @override
  Widget build(BuildContext context) {
    final columns = suggestionColumns(MediaQuery.sizeOf(context).width);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (_videos.isNotEmpty)
          Padding(
            padding: EdgeInsets.only(top: 24, bottom: 8),
            child: Text(tr('Autres vidéos'), style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
          ),
        for (var i = 0; i < _videos.length; i += columns)
          Padding(
            padding: const EdgeInsets.only(bottom: 16),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              spacing: 10,
              children: [for (var j = i; j < i + columns; j++) Expanded(child: j < _videos.length ? VideoCard(_videos[j]) : const SizedBox())],
            ),
          ),
        if (_busy) const Center(child: Loading()) else if (_next != null) OutlinedButton(onPressed: _load, child: Text(tr('Voir plus'))),
      ],
    );
  }
}
