import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/i18n/i18n.dart';
import '../../video/data/video_repository.dart';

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
