import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/i18n/i18n.dart';
import '../../../core/network/api_error.dart';
import '../../video/data/video_repository.dart';
import '../data/communication.dart';

/// Ce qu'il faut pour lancer un direct : titre, public, personnes filmées, droits.
class StartLiveSheet extends ConsumerStatefulWidget {
  const StartLiveSheet({super.key});

  @override
  ConsumerState<StartLiveSheet> createState() => _StartLiveSheetState();
}

class _StartLiveSheetState extends ConsumerState<StartLiveSheet> {
  final _title = TextEditingController();
  final _performers = <String>{};
  var _subscribers = false;
  var _attest = false;
  var _busy = false;
  String? _error;

  @override
  void dispose() {
    _title.dispose();
    super.dispose();
  }

  Future<void> _start() async {
    setState(() => _busy = true);
    try {
      final access = await ref.read(communicationProvider).startLive(_title.text.trim(), _subscribers, _performers.toList());
      if (mounted) Navigator.pop(context, access);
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
  Widget build(BuildContext context) {
    final others = (ref.watch(performersProvider).value ?? []).where((p) => !p.isSelf && p.status == 'verified').toList();
    return Padding(
      padding: EdgeInsets.fromLTRB(20, 20, 20, 20 + MediaQuery.viewInsetsOf(context).bottom),
      child: SingleChildScrollView(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          spacing: 10,
          children: [
            TextField(
              controller: _title,
              maxLength: 120,
              onChanged: (_) => setState(() {}),
              decoration: InputDecoration(labelText: tr('Titre du direct')),
            ),
            SegmentedButton<bool>(
              segments: [
                ButtonSegment(value: false, label: Text(tr('Gratuit'))),
                ButtonSegment(value: true, label: Text(tr('Abonnés'))),
              ],
              selected: {_subscribers},
              onSelectionChanged: (v) => setState(() => _subscribers = v.first),
            ),
            if (others.isNotEmpty) ...[
              Text(tr('Autres personnes à l’image')),
              Wrap(
                spacing: 8,
                children: [
                  for (final p in others)
                    FilterChip(label: Text(p.name), selected: _performers.contains(p.id), onSelected: (on) => setState(() => on ? _performers.add(p.id) : _performers.remove(p.id))),
                ],
              ),
            ],
            CheckboxListTile(
              contentPadding: EdgeInsets.zero,
              controlAffinity: ListTileControlAffinity.leading,
              value: _attest,
              onChanged: (v) => setState(() => _attest = v ?? false),
              title: Text(tr('J’atteste que toute personne à l’image est majeure, consentante et déclarée ci-dessus.')),
            ),
            if (_error != null) Text(_error!, style: TextStyle(color: Theme.of(context).colorScheme.error)),
            FilledButton.icon(
              onPressed: _attest && !_busy && _title.text.trim().length >= 3 ? _start : null,
              icon: const Icon(Icons.sensors),
              label: Text(tr('Lancer un direct')),
            ),
          ],
        ),
      ),
    );
  }
}
