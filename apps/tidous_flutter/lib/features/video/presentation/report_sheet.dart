import '../../../core/i18n/i18n.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/network/api_error.dart';
import '../data/video_repository.dart';

const reportReasons = {
  'minor': 'Une personne semble mineure',
  'no_consent': 'Publié sans l’accord de la personne filmée',
  'violence': 'Violence ou contenu illégal',
  'spam': 'Arnaque ou publicité abusive',
  'copyright': 'Vidéo volée (droits d’auteur)',
  'other': 'Autre problème',
};

const pictureReasons = ['minor', 'no_consent', 'violence', 'spam', 'other'];

Future<void> showReportSheet(BuildContext context, String videoId) => _show(context, _ReportSheet(videoId: videoId));

/// Photo de profil ou bannière d'un compte.
Future<void> showPictureReportSheet(BuildContext context, String username) => _show(context, _ReportSheet(username: username));

Future<void> _show(BuildContext context, Widget sheet) async {
  final sent = await showModalBottomSheet<bool>(context: context, isScrollControlled: true, showDragHandle: true, backgroundColor: TidousColors.background, builder: (_) => sheet);
  if (sent == true && context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(tr('Signalement envoyé. Merci.'))));
}

class _ReportSheet extends ConsumerStatefulWidget {
  const _ReportSheet({this.videoId, this.username});

  /// L'un des deux : la vidéo signalée, ou le compte dont la photo l'est.
  final String? videoId, username;

  @override
  ConsumerState<_ReportSheet> createState() => _ReportSheetState();
}

class _ReportSheetState extends ConsumerState<_ReportSheet> {
  final _details = TextEditingController();
  String? _reason, _error;
  bool _busy = false;

  @override
  void dispose() {
    _details.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    if (_reason == null) return setState(() => _error = tr('Choisissez un motif.'));
    setState(() => _busy = true);
    try {
      final repository = ref.read(videoRepositoryProvider);
      final username = widget.username;
      await (username == null ? repository.report(widget.videoId!, _reason!, _details.text.trim()) : repository.reportPicture(username, _reason!));
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      if (mounted) {
        setState(() {
          _busy = false;
          _error = errorMessage(e);
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) => Padding(
    padding: EdgeInsets.fromLTRB(20, 0, 20, 20 + MediaQuery.viewInsetsOf(context).bottom),
    child: SingleChildScrollView(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(widget.username == null ? tr('Signaler cette vidéo') : tr('Signaler la photo'), style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800)),
          const SizedBox(height: 8),
          RadioGroup<String>(
            groupValue: _reason,
            onChanged: (v) => setState(() => _reason = v),
            child: Column(
              children: [
                for (final r in reportReasons.entries.where((r) => widget.username == null || pictureReasons.contains(r.key)))
                  RadioListTile<String>(contentPadding: EdgeInsets.zero, value: r.key, title: Text(tr(r.value))),
              ],
            ),
          ),
          if (widget.username == null)
            TextField(
              controller: _details,
              maxLength: 1000,
              maxLines: 2,
              decoration: InputDecoration(labelText: tr('Précisions (facultatif)')),
            ),
          if (_error != null) Text(_error!, style: TextStyle(color: Theme.of(context).colorScheme.error)),
          FilledButton(onPressed: _busy ? null : _send, child: Text(tr('Envoyer le signalement'))),
        ],
      ),
    ),
  );
}
