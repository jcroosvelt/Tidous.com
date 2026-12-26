import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/network/api_error.dart';
import '../../auth/domain/profile.dart';
import '../../auth/presentation/register_page.dart';
import '../data/video_repository.dart';

/// Déclaration d'une personne filmée : identité, majorité et consentement signé.
class PerformerSheet extends ConsumerStatefulWidget {
  const PerformerSheet({super.key, this.self = false});

  /// Vrai pour la pièce du créateur lui-même.
  final bool self;

  @override
  ConsumerState<PerformerSheet> createState() => _PerformerSheetState();
}

class _PerformerSheetState extends ConsumerState<PerformerSheet> {
  final _name = TextEditingController();
  final _birth = TextEditingController();
  PickedFile? _identity;
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _name.dispose();
    _birth.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    final birth = parseBirthDate(_birth.text);
    final error = _name.text.trim().length < 2
        ? 'Indiquez le nom complet.'
        : birth == null
        ? 'Date de naissance invalide (JJ/MM/AAAA).'
        : !isAdult(birth, DateTime.now())
        ? 'Interdit : cette personne a moins de 18 ans.'
        : _identity == null
        ? 'Joignez la pièce d’identité.'
        : null;
    if (error != null) return setState(() => _error = error);
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref.read(videoRepositoryProvider).createPerformer(legalName: _name.text.trim(), birth: birth!, identity: _identity!, self: widget.self);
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

  Widget _file(String label, PickedFile? file, void Function(PickedFile) set) => OutlinedButton.icon(
    style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(48)),
    icon: Icon(file == null ? Icons.attach_file : Icons.check_circle, color: file == null ? null : const Color(0xFF4ADE80)),
    label: Text(file?.name ?? label, overflow: TextOverflow.ellipsis),
    onPressed: () async {
      final picked = await ref.read(pickerProvider)(['jpg', 'jpeg', 'png', 'pdf']);
      if (picked != null && mounted) setState(() => set(picked));
    },
  );

  @override
  Widget build(BuildContext context) => Padding(
    padding: EdgeInsets.fromLTRB(20, 0, 20, 20 + MediaQuery.viewInsetsOf(context).bottom),
    child: SingleChildScrollView(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 12,
        children: [
          Text(widget.self ? 'Ma pièce d’identité' : 'Personne filmée', style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800)),
          Text(
            widget.self ? 'Demandée une seule fois. Seul un administrateur la consulte pour vérifier votre âge.' : 'Seul un administrateur consulte la pièce pour vérifier l’âge.',
            style: const TextStyle(color: TidousColors.muted),
          ),
          TextField(
            controller: _name,
            decoration: const InputDecoration(labelText: 'Nom complet (comme sur la pièce)'),
          ),
          TextField(
            controller: _birth,
            keyboardType: TextInputType.datetime,
            decoration: const InputDecoration(labelText: 'Date de naissance (JJ/MM/AAAA)'),
          ),
          _file('Pièce d’identité', _identity, (f) => _identity = f),
          if (_error != null) Text(_error!, style: TextStyle(color: Theme.of(context).colorScheme.error)),
          FilledButton(
            onPressed: _busy ? null : _save,
            child: Text(
              _busy
                  ? 'Envoi…'
                  : widget.self
                  ? 'Envoyer ma pièce'
                  : 'Ajouter cette personne',
            ),
          ),
        ],
      ),
    ),
  );
}
