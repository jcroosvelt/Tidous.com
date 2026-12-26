import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/i18n/i18n.dart';
import '../../../core/network/api_error.dart';
import '../../video/data/video_repository.dart';
import '../data/library.dart';

/// Nom et visibilité d'une liste. Renvoie null si la personne annule.
Future<({String title, bool public})?> askPlaylist(BuildContext context, {String title = '', bool public = false}) =>
    showDialog<({String title, bool public})>(context: context, builder: (_) => _PlaylistForm(title, public));

class _PlaylistForm extends ConsumerStatefulWidget {
  const _PlaylistForm(this.title, this.public);
  final String title;
  final bool public;

  @override
  ConsumerState<_PlaylistForm> createState() => _PlaylistFormState();
}

class _PlaylistFormState extends ConsumerState<_PlaylistForm> {
  late final _title = TextEditingController(text: widget.title);
  late bool _public = widget.public;

  @override
  void dispose() {
    _title.dispose();
    super.dispose();
  }

  void _done() {
    if (_title.text.trim().isNotEmpty) Navigator.pop(context, (title: _title.text.trim(), public: _public));
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
    title: Text(widget.title.isEmpty ? tr('Nouvelle liste') : tr('Modifier la liste')),
    content: Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        TextField(
          controller: _title,
          autofocus: true,
          maxLength: 80,
          decoration: InputDecoration(labelText: tr('Nom de la liste')),
          onSubmitted: (_) => _done(),
        ),
        // Seul un créateur peut montrer une liste sur sa chaîne.
        if (ref.watch(creatorProvider))
          SwitchListTile(contentPadding: EdgeInsets.zero, title: Text(tr('Visible sur ma chaîne')), value: _public, onChanged: (value) => setState(() => _public = value)),
      ],
    ),
    actions: [
      TextButton(onPressed: () => Navigator.pop(context), child: Text(tr('Annuler'))),
      FilledButton(onPressed: _done, child: Text(tr('Valider'))),
    ],
  );
}

/// Ajouter une publication à ses listes, ou l'en retirer.
Future<void> showPlaylistSheet(BuildContext context, String videoId) => showModalBottomSheet<void>(context: context, showDragHandle: true, builder: (_) => _PlaylistSheet(videoId));

class _PlaylistSheet extends ConsumerStatefulWidget {
  const _PlaylistSheet(this.videoId);
  final String videoId;

  @override
  ConsumerState<_PlaylistSheet> createState() => _PlaylistSheetState();
}

class _PlaylistSheetState extends ConsumerState<_PlaylistSheet> {
  late Future<List<Playlist>> _lists = _load();
  String? _error;

  Future<List<Playlist>> _load() => ref.read(libraryRepositoryProvider).playlists(video: widget.videoId);

  Future<void> _apply(Future<void> Function(LibraryRepository repo) action) async {
    try {
      await action(ref.read(libraryRepositoryProvider));
      _error = null;
    } catch (e) {
      _error = errorMessage(e);
    }
    if (mounted) setState(() => _lists = _load());
  }

  Future<void> _create() async {
    final list = await askPlaylist(context);
    if (list != null) await _apply((repo) async => repo.setIn(await repo.create(list.title, list.public), widget.videoId, true));
  }

  @override
  Widget build(BuildContext context) => SafeArea(
    child: FutureBuilder(
      future: _lists,
      builder: (context, snapshot) => ListView(
        shrinkWrap: true,
        padding: const EdgeInsets.only(bottom: 12),
        children: [
          ListTile(
            title: Text(tr('Ajouter à une liste'), style: const TextStyle(fontWeight: FontWeight.w800)),
          ),
          if (_error != null) ListTile(leading: const Icon(Icons.error_outline), title: Text(_error!)),
          if (snapshot.hasError) ListTile(title: Text(errorMessage(snapshot.error!))),
          for (final list in snapshot.data ?? const <Playlist>[])
            CheckboxListTile(
              value: list.contains,
              title: Text(list.title),
              secondary: Icon(list.public ? Icons.public : Icons.lock_outline),
              onChanged: (value) => _apply((repo) => repo.setIn(list.id, widget.videoId, value ?? false)),
            ),
          ListTile(leading: const Icon(Icons.add), title: Text(tr('Nouvelle liste')), onTap: _create),
        ],
      ),
    ),
  );
}
