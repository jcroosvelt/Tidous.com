import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/network/api_error.dart';
import '../data/video_repository.dart';
import 'performer_sheet.dart';

const _maxBytes = 500 * 1024 * 1024;

class UploadPage extends ConsumerStatefulWidget {
  const UploadPage({super.key});

  @override
  ConsumerState<UploadPage> createState() => _UploadPageState();
}

class _UploadPageState extends ConsumerState<UploadPage> {
  final _title = TextEditingController();
  final _description = TextEditingController();
  final _people = <String>{};
  PickedFile? _file;
  String? _category, _uploadId, _error;
  bool _private = false, _nobody = false, _attest = false, _busy = false;
  double _progress = 0;

  @override
  void dispose() {
    _title.dispose();
    _description.dispose();
    super.dispose();
  }

  Future<void> _choose() async {
    final picked = await ref.read(pickerProvider)(['mp4', 'mov', 'webm']);
    if (picked == null || !mounted) return;
    final error = picked.mime == null
        ? 'Formats acceptés : MP4, MOV ou WebM.'
        : picked.size > _maxBytes
        ? 'La vidéo dépasse 500 Mo.'
        : null;
    setState(() {
      _error = error;
      if (error != null) return;
      _file = picked;
      _uploadId = null;
      _progress = 0;
    });
  }

  Future<void> _publish() async {
    final error = _file == null
        ? 'Choisissez une vidéo.'
        : _title.text.trim().length < 3
        ? 'Le titre doit faire au moins 3 caractères.'
        : _category == null
        ? 'Choisissez une catégorie.'
        : !_nobody && _people.isEmpty
        ? 'Indiquez les personnes filmées, ou cochez « Personne n’apparaît ».'
        : !_attest
        ? 'Cochez l’engagement sur les droits et le consentement.'
        : null;
    if (error != null) return setState(() => _error = error);
    setState(() {
      _busy = true;
      _error = null;
    });
    final repository = ref.read(videoRepositoryProvider);
    try {
      // Après un échec de publication, le fichier déjà envoyé est réutilisé.
      _uploadId ??= await repository.upload(
        'video',
        _file!,
        onProgress: (p) {
          if (mounted) setState(() => _progress = p);
        },
      );
      await repository.publish(
        uploadId: _uploadId!,
        title: _title.text.trim(),
        description: _description.text.trim(),
        categoryId: _category!,
        private: _private,
        performerIds: _nobody ? [] : _people.toList(),
      );
      ref.invalidate(myVideosProvider);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Vidéo envoyée. Elle sera visible après validation.')));
      context.go('/chaine');
    } catch (e) {
      if (mounted) {
        setState(() {
          _busy = false;
          _error = errorMessage(e);
        });
      }
    }
  }

  Widget _section(String text) => Padding(
    padding: const EdgeInsets.only(top: 22, bottom: 8),
    child: Text(text, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
  );

  @override
  Widget build(BuildContext context) {
    final categories = ref.watch(categoriesProvider).value ?? [];
    final performers = ref.watch(performersProvider).value ?? [];
    return Scaffold(
      appBar: AppBar(
        leading: IconButton(tooltip: 'Fermer', icon: const Icon(Icons.close), onPressed: _busy ? null : () => context.canPop() ? context.pop() : context.go('/')),
        title: const Text('Publier une vidéo'),
      ),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(20, 8, 20, 32),
        children: [
          InkWell(
            onTap: _busy ? null : _choose,
            borderRadius: BorderRadius.circular(20),
            child: Container(
              height: 160,
              decoration: BoxDecoration(
                color: TidousColors.surface,
                borderRadius: BorderRadius.circular(20),
                border: Border.all(color: TidousColors.pink, width: 1.5),
              ),
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Icon(_file == null ? Icons.cloud_upload_outlined : Icons.movie_outlined, size: 44, color: TidousColors.pink),
                  const SizedBox(height: 8),
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 16),
                    child: Text(
                      _file?.name ?? 'Choisir une vidéo',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontWeight: FontWeight.w700),
                    ),
                  ),
                  Text(
                    _file == null ? 'MP4, MOV ou WebM, 500 Mo maximum' : '${(_file!.size / 1024 / 1024).toStringAsFixed(1)} Mo — toucher pour changer',
                    style: const TextStyle(color: TidousColors.muted, fontSize: 12),
                  ),
                ],
              ),
            ),
          ),
          _section('Détails'),
          TextField(
            controller: _title,
            maxLength: 120,
            decoration: const InputDecoration(labelText: 'Titre'),
          ),
          TextField(
            controller: _description,
            maxLength: 2000,
            maxLines: 3,
            decoration: const InputDecoration(labelText: 'Description'),
          ),
          _section('Catégorie'),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [for (final c in categories) ChoiceChip(label: Text(c.name), selected: _category == c.id, onSelected: (_) => setState(() => _category = c.id))],
          ),
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            title: const Text('Vidéo privée'),
            subtitle: const Text('Visible par vous seul.'),
            value: _private,
            onChanged: (v) => setState(() => _private = v),
          ),
          _section('Personnes filmées'),
          CheckboxListTile(
            contentPadding: EdgeInsets.zero,
            controlAffinity: ListTileControlAffinity.leading,
            title: const Text('Personne n’apparaît dans cette vidéo'),
            value: _nobody,
            onChanged: (v) => setState(() => _nobody = v ?? false),
          ),
          if (!_nobody) ...[
            for (final p in performers)
              CheckboxListTile(
                contentPadding: EdgeInsets.zero,
                controlAffinity: ListTileControlAffinity.leading,
                title: Text(p.name),
                subtitle: Text(switch (p.status) {
                  'verified' => 'Vérifiée',
                  'rejected' => 'Refusée',
                  _ => 'Vérification en attente',
                }),
                value: _people.contains(p.id),
                onChanged: p.status == 'rejected' ? null : (v) => setState(() => v == true ? _people.add(p.id) : _people.remove(p.id)),
              ),
            OutlinedButton.icon(
              icon: const Icon(Icons.person_add_alt),
              label: const Text('Ajouter une personne'),
              onPressed: () async {
                final added = await showModalBottomSheet<bool>(
                  context: context,
                  isScrollControlled: true,
                  showDragHandle: true,
                  backgroundColor: TidousColors.background,
                  builder: (_) => const PerformerSheet(),
                );
                if (added == true) ref.invalidate(performersProvider);
              },
            ),
          ],
          const SizedBox(height: 12),
          CheckboxListTile(
            contentPadding: EdgeInsets.zero,
            controlAffinity: ListTileControlAffinity.leading,
            value: _attest,
            onChanged: (v) => setState(() => _attest = v ?? false),
            title: const Text('Je détiens les droits de cette vidéo et toute personne visible est majeure et consentante.'),
          ),
          if (_error != null)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: Text(_error!, style: TextStyle(color: Theme.of(context).colorScheme.error)),
            ),
          if (_busy)
            Padding(
              padding: const EdgeInsets.only(top: 12),
              child: LinearProgressIndicator(value: _progress > 0 && _progress < 1 ? _progress : null),
            ),
          const SizedBox(height: 16),
          FilledButton(onPressed: _busy ? null : _publish, child: Text(_busy ? 'Envoi en cours…' : 'Publier')),
        ],
      ),
    );
  }
}
