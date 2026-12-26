import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/network/api_error.dart';
import '../data/video_repository.dart';
import 'video_tile.dart';

/// Autres vidéos sous le lecteur : dix, puis dix de plus à la demande.
class Suggestions extends ConsumerStatefulWidget {
  const Suggestions(this.current, {super.key});
  final String current;

  @override
  ConsumerState<Suggestions> createState() => _SuggestionsState();
}

class _SuggestionsState extends ConsumerState<Suggestions> {
  static const _step = 10;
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
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      if (_videos.isNotEmpty)
        const Padding(
          padding: EdgeInsets.only(top: 24, bottom: 8),
          child: Text('Autres vidéos', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
        ),
      for (final video in _videos) VideoTile(video),
      if (_busy) const Center(child: CircularProgressIndicator()) else if (_next != null) OutlinedButton(onPressed: _load, child: const Text('Voir plus')),
    ],
  );
}
