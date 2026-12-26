import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/network/api_error.dart';
import '../../billing/data/billing.dart';
import '../../billing/presentation/price_fields.dart';
import '../data/video_repository.dart';
import 'performer_sheet.dart';

const _maxVideo = 500 * 1024 * 1024;
const _maxPhoto = 15 * 1024 * 1024;

class UploadPage extends ConsumerStatefulWidget {
  const UploadPage({super.key, this.story = false});

  /// Story : photo ou vidéo courte, visible 24 h.
  final bool story;

  @override
  ConsumerState<UploadPage> createState() => _UploadPageState();
}

class _UploadPageState extends ConsumerState<UploadPage> {
  final _title = TextEditingController();
  final _description = TextEditingController();
  final _people = <String>{};
  final _htg = TextEditingController();
  final _usd = TextEditingController();
  String _kind = 'video', _access = 'free';
  PickedFile? _file;
  String? _category, _uploadId, _error;
  bool _private = false, _nobody = false, _attest = false, _busy = false, _appears = false;
  double _progress = 0;

  @override
  void dispose() {
    _title.dispose();
    _htg.dispose();
    _usd.dispose();
    _description.dispose();
    super.dispose();
  }

  Future<void> _choose() async {
    final photo = _kind == 'photo';
    final picked = await ref.read(pickerProvider)(photo ? ['jpg', 'jpeg', 'png'] : ['mp4', 'mov', 'webm']);
    if (picked == null || !mounted) return;
    final error = picked.mime == null || picked.mime!.startsWith('image/') != photo
        ? (photo ? 'Formats acceptés : JPG ou PNG.' : 'Formats acceptés : MP4, MOV ou WebM.')
        : picked.size > (photo ? _maxPhoto : _maxVideo)
        ? (photo ? 'La photo dépasse 15 Mo.' : 'La vidéo dépasse 500 Mo.')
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
    final me = ref.read(performersProvider).value?.where((p) => p.isSelf && p.status != 'rejected').firstOrNull;
    final error = me == null
        ? 'Envoyez d’abord votre pièce d’identité (une seule fois).'
        : _file == null
        ? 'Choisissez un fichier.'
        : !widget.story && _title.text.trim().length < 3
        ? 'Le titre doit faire au moins 3 caractères.'
        : !widget.story && _category == null
        ? 'Choisissez une catégorie.'
        : !_nobody && _people.isEmpty && !_appears
        ? 'Indiquez les personnes filmées, ou cochez « Personne n’apparaît ».'
        : _access == 'paid' && (parsePrice(_usd.text) == null || (parsePrice(_htg.text) == null && _htg.text.trim().isNotEmpty))
        ? 'Indiquez le prix en dollars (les gourdes peuvent rester vides).'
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
        _kind,
        _file!,
        onProgress: (p) {
          if (mounted) setState(() => _progress = p);
        },
      );
      await repository.publish(
        uploadId: _uploadId!,
        title: widget.story && _title.text.trim().length < 3 ? 'Story' : _title.text.trim(),
        description: _description.text.trim(),
        categoryId: _category ?? ref.read(categoriesProvider).value!.first.id,
        story: widget.story,
        private: _private,
        performerIds: _nobody ? [] : [if (_appears) me!.id, ..._people],
        kind: _kind,
        access: _access,
        priceHtg: parsePrice(_htg.text),
        priceUsd: parsePrice(_usd.text),
      );
      ref.invalidate(myVideosProvider);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Envoyé. La publication sera visible après validation.')));
      context.go(widget.story ? '/' : '/chaine');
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
    final all = ref.watch(performersProvider).value ?? [];
    final me = all.where((p) => p.isSelf && p.status != 'rejected').firstOrNull;
    final performers = all.where((p) => !p.isSelf).toList();
    Future<void> addPerson({bool self = false}) async {
      final added = await showModalBottomSheet<bool>(
        context: context,
        isScrollControlled: true,
        showDragHandle: true,
        backgroundColor: TidousColors.background,
        builder: (_) => PerformerSheet(self: self),
      );
      if (added == true) ref.invalidate(performersProvider);
    }

    // Publier est réservé aux créateurs : sinon, on propose de le devenir.
    if (me?.status != 'verified') {
      return Scaffold(
        appBar: AppBar(
          leading: IconButton(tooltip: 'Fermer', icon: const Icon(Icons.close), onPressed: () => context.canPop() ? context.pop() : context.go('/')),
          title: const Text('Devenir créateur'),
        ),
        body: ListView(
          padding: const EdgeInsets.all(20),
          children: [
            const Text('Seuls les créateurs vérifiés peuvent publier et mettre des stories. Sans cela, vous pouvez regarder et commenter.'),
            const SizedBox(height: 16),
            Card(
              color: TidousColors.surface,
              child: ListTile(
                leading: Icon(me?.status == 'verified' ? Icons.verified : Icons.badge_outlined, color: me?.status == 'verified' ? const Color(0xFF4ADE80) : TidousColors.pink),
                title: Text(
                  me == null
                      ? 'Vérifiez votre identité'
                      : me.status == 'verified'
                      ? 'Identité vérifiée'
                      : 'Pièce en cours de vérification',
                ),
                subtitle: Text(me == null ? 'Une seule fois, avec votre pièce d’identité.' : 'Vous n’aurez plus à l’envoyer.'),
                trailing: me == null ? FilledButton(onPressed: () => addPerson(self: true), child: const Text('Envoyer')) : null,
              ),
            ),
          ],
        ),
      );
    }

    return Scaffold(
      appBar: AppBar(
        leading: IconButton(tooltip: 'Fermer', icon: const Icon(Icons.close), onPressed: _busy ? null : () => context.canPop() ? context.pop() : context.go('/')),
        title: Text(widget.story ? 'Nouvelle story' : 'Publier'),
      ),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(20, 8, 20, 32),
        children: [
          SegmentedButton<String>(
            segments: const [
              ButtonSegment(value: 'video', label: Text('Vidéo'), icon: Icon(Icons.movie_outlined)),
              ButtonSegment(value: 'photo', label: Text('Photo'), icon: Icon(Icons.photo_outlined)),
            ],
            selected: {_kind},
            onSelectionChanged: _busy
                ? null
                : (v) => setState(() {
                    _kind = v.first;
                    _file = null;
                    _uploadId = null;
                  }),
          ),
          const SizedBox(height: 12),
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
                  Icon(
                    _file == null
                        ? Icons.cloud_upload_outlined
                        : _kind == 'photo'
                        ? Icons.photo_outlined
                        : Icons.movie_outlined,
                    size: 44,
                    color: TidousColors.pink,
                  ),
                  const SizedBox(height: 8),
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 16),
                    child: Text(
                      _file?.name ?? (_kind == 'photo' ? 'Choisir une photo' : 'Choisir une vidéo'),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontWeight: FontWeight.w700),
                    ),
                  ),
                  Text(
                    _file == null
                        ? (_kind == 'photo' ? 'JPG ou PNG, 15 Mo maximum' : 'MP4, MOV ou WebM, 500 Mo maximum')
                        : '${(_file!.size / 1024 / 1024).toStringAsFixed(1)} Mo — toucher pour changer',
                    style: const TextStyle(color: TidousColors.muted, fontSize: 12),
                  ),
                ],
              ),
            ),
          ),
          if (widget.story)
            const Padding(
              padding: EdgeInsets.only(top: 12),
              child: Text('Visible 24 h après validation. Une vidéo est coupée à 2 minutes.', style: TextStyle(color: TidousColors.muted)),
            ),
          _section('Détails'),
          TextField(
            controller: _title,
            maxLength: 120,
            decoration: InputDecoration(labelText: widget.story ? 'Légende (facultatif)' : 'Titre'),
          ),
          if (!widget.story) ...[
            TextField(
              controller: _description,
              maxLength: 2000,
              maxLines: 3,
              decoration: const InputDecoration(labelText: 'Légende'),
            ),
            _section('Catégorie'),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [for (final c in categories) ChoiceChip(label: Text(c.name), selected: _category == c.id, onSelected: (_) => setState(() => _category = c.id))],
            ),
          ],
          if (!widget.story)
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('Publication privée'),
              subtitle: const Text('Visible par vous seul.'),
              value: _private,
              onChanged: (v) => setState(() => _private = v),
            ),
          _section('Qui peut voir ?'),
          Wrap(
            spacing: 8,
            children: [
              for (final (value, label) in [('free', 'Gratuit'), ('subscribers', 'Mes abonnés'), ('paid', 'Payant à l’unité')])
                ChoiceChip(label: Text(label), selected: _access == value, onSelected: (_) => setState(() => _access = value)),
            ],
          ),
          if (_access == 'paid')
            Padding(
              padding: const EdgeInsets.only(top: 12),
              child: PriceFields(htg: _htg, usd: _usd),
            ),
          if (_access == 'subscribers') TextButton.icon(onPressed: () => context.push('/tarifs'), icon: const Icon(Icons.sell_outlined), label: const Text('Fixer le prix de mon abonnement')),
          _section('Personnes filmées'),
          CheckboxListTile(
            contentPadding: EdgeInsets.zero,
            controlAffinity: ListTileControlAffinity.leading,
            title: const Text('Personne n’apparaît'),
            value: _nobody,
            onChanged: (v) => setState(() => _nobody = v ?? false),
          ),
          if (!_nobody) ...[
            CheckboxListTile(
              contentPadding: EdgeInsets.zero,
              controlAffinity: ListTileControlAffinity.leading,
              title: const Text('J’apparais'),
              value: _appears,
              onChanged: (v) => setState(() => _appears = v ?? false),
            ),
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
            OutlinedButton.icon(icon: const Icon(Icons.person_add_alt), label: const Text('Ajouter une autre personne'), onPressed: addPerson),
          ],
          const SizedBox(height: 12),
          CheckboxListTile(
            contentPadding: EdgeInsets.zero,
            controlAffinity: ListTileControlAffinity.leading,
            value: _attest,
            onChanged: (v) => setState(() => _attest = v ?? false),
            title: const Text('Je détiens les droits et toute personne visible est majeure et consentante.'),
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
