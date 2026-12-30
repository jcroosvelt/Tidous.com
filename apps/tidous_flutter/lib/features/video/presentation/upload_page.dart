import '../../../core/widgets/loading.dart';
import '../../../core/i18n/i18n.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/network/api_error.dart';
import '../../billing/data/billing.dart';
import '../../billing/presentation/price_fields.dart';
import '../data/video_repository.dart';
import 'media_gallery.dart';
import 'performer_sheet.dart';
import 'schedule_field.dart';

class UploadPage extends ConsumerStatefulWidget {
  const UploadPage({super.key, this.story = false, this.requestId});

  /// Livraison d'une commande privée : toujours en privé.
  final String? requestId;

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
  String _access = 'free';
  bool _reel = false;
  List<PickedFile> _files = [];

  /// Faux tant que l'on choisit dans la galerie.
  bool _chosen = false;

  /// Après un échec, ce qui est déjà envoyé ou publié n'est pas refait.
  final _uploads = <PickedFile, String>{};
  final _published = <PickedFile>{};
  final _group = newGroupId();
  int _current = 0;
  String? _error;
  bool _private = false, _nobody = false, _attest = false, _busy = false, _appears = false;
  double _progress = 0;

  /// Nulle : mise en ligne dès que possible.
  DateTime? _publishAt;

  @override
  void dispose() {
    _title.dispose();
    _htg.dispose();
    _usd.dispose();
    _description.dispose();
    super.dispose();
  }

  Future<void> _publish() async {
    final me = ref.read(performersProvider).value?.where((p) => p.isSelf && p.status != 'rejected').firstOrNull;
    final error = me == null
        ? tr('Envoyez d’abord votre pièce d’identité (une seule fois).')
        : _files.isEmpty
        ? tr('Choisissez au moins une photo ou une vidéo.')
        : !widget.story && _reel && _files.any((f) => (f.seconds ?? 0) > 91)
        ? tr('Un reel dure 90 secondes au maximum.')
        : !widget.story && _title.text.trim().length < 3
        ? tr('Le titre doit faire au moins 3 caractères.')
        : !_nobody && _people.isEmpty && !_appears
        ? tr('Indiquez les personnes filmées, ou cochez « Personne n’apparaît ».')
        : _access == 'paid' && (parsePrice(_usd.text) == null || (parsePrice(_htg.text) == null && _htg.text.trim().isNotEmpty))
        ? tr('Indiquez le prix en dollars (les gourdes peuvent rester vides).')
        : _publishAt != null && !validSchedule(_publishAt!)
        ? tr('Choisissez une date à venir, dans les 90 jours.')
        : !_attest
        ? tr('Cochez l’engagement sur les droits et le consentement.')
        : null;
    if (error != null) return setState(() => _error = error);
    setState(() {
      _busy = true;
      _error = null;
    });
    final repository = ref.read(videoRepositoryProvider);
    try {
      for (final (index, file) in _files.indexed) {
        if (_published.contains(file)) continue;
        if (mounted) {
          setState(() {
            _current = index + 1;
            _progress = 0;
          });
        }
        final kind = file.mime!.startsWith('image/') ? 'photo' : 'video';
        _uploads[file] ??= await repository.upload(
          kind,
          file,
          onProgress: (p) {
            if (mounted) setState(() => _progress = p);
          },
        );
        await repository.publish(
          uploadId: _uploads[file]!,
          title: widget.story && _title.text.trim().length < 3 ? tr('Story') : _title.text.trim(),
          description: _description.text.trim(),
          story: widget.story,
          reel: !widget.story && _reel && kind == 'video',
          groupId: widget.story || _files.length == 1 ? null : _group,
          private: _private || widget.requestId != null,
          requestId: widget.requestId,
          performerIds: _nobody ? [] : [if (_appears) me!.id, ..._people],
          kind: kind,
          access: widget.requestId != null ? 'free' : _access,
          priceHtg: parsePrice(_htg.text),
          priceUsd: parsePrice(_usd.text),
          publishAt: _publishAt,
        );
        _published.add(file);
      }
      ref.invalidate(myVideosProvider);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            widget.requestId != null
                ? tr('Envoyé. Quand les médias sont prêts, touchez « Livrer ».')
                : _publishAt != null
                ? tr('Envoyé. La mise en ligne aura lieu à l’heure choisie.')
                : tr('Envoyé. Elle sera en ligne dès que le traitement sera terminé.'),
          ),
        ),
      );
      context.go(
        widget.requestId != null
            ? '/commandes'
            : widget.story
            ? '/'
            : '/chaine',
      );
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
          leading: IconButton(tooltip: tr('Fermer'), icon: const Icon(Icons.close), onPressed: () => context.canPop() ? context.pop() : context.go('/')),
          title: Text(tr('Devenir créateur')),
        ),
        body: ListView(
          padding: const EdgeInsets.all(20),
          children: [
            Text(tr('Seuls les créateurs vérifiés peuvent publier et mettre des stories. Sans cela, vous pouvez regarder et commenter.')),
            const SizedBox(height: 16),
            Card(
              color: TidousColors.surface,
              child: ListTile(
                leading: Icon(me?.status == 'verified' ? Icons.verified : Icons.badge_outlined, color: me?.status == 'verified' ? const Color(0xFF4ADE80) : TidousColors.pink),
                title: Text(
                  me == null
                      ? tr('Vérifiez votre identité')
                      : me.status == 'verified'
                      ? tr('Identité vérifiée')
                      : tr('Pièce en cours de vérification'),
                ),
                subtitle: Text(me == null ? tr('Une seule fois, avec votre pièce d’identité.') : tr('Vous n’aurez plus à l’envoyer.')),
                trailing: me == null ? FilledButton(onPressed: () => addPerson(self: true), child: Text(tr('Envoyer'))) : null,
              ),
            ),
          ],
        ),
      );
    }

    if (!_chosen) {
      return Scaffold(
        appBar: AppBar(
          leading: IconButton(tooltip: tr('Fermer'), icon: const Icon(Icons.close), onPressed: () => context.canPop() ? context.pop() : context.go('/')),
          title: Text(widget.story ? tr('Nouvelle story') : tr('Nouvelle publication')),
        ),
        body: MediaGallery(
          story: widget.story,
          initial: _files,
          onContinue: (files) => setState(() {
            _files = files;
            _chosen = true;
            _error = null;
          }),
        ),
      );
    }

    return Scaffold(
      appBar: AppBar(
        leading: IconButton(tooltip: tr('Retour à la galerie'), icon: const Icon(Icons.arrow_back), onPressed: _busy || _published.isNotEmpty ? null : () => setState(() => _chosen = false)),
        title: Text(widget.story ? tr('Nouvelle story') : tr('Publier')),
      ),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(20, 8, 20, 32),
        children: [
          SizedBox(
            height: 110,
            child: ListView(
              scrollDirection: Axis.horizontal,
              children: [
                for (final file in _files)
                  Padding(
                    padding: const EdgeInsets.only(right: 8),
                    child: ClipRRect(
                      borderRadius: BorderRadius.circular(14),
                      child: SizedBox(width: 110, child: MediaThumb(file, key: ObjectKey(file))),
                    ),
                  ),
              ],
            ),
          ),
          if (widget.story)
            Padding(
              padding: EdgeInsets.only(top: 12),
              child: Text(tr('Visible pendant 24 heures. Une vidéo dure 2 minutes au maximum.'), style: TextStyle(color: TidousColors.muted)),
            ),
          _section(tr('Détails')),
          TextField(
            controller: _title,
            maxLength: 120,
            decoration: InputDecoration(labelText: widget.story ? tr('Légende (facultatif)') : tr('Titre')),
          ),
          if (!widget.story) ...[
            TextField(
              controller: _description,
              maxLength: 2000,
              maxLines: 3,
              decoration: InputDecoration(labelText: tr('Légende')),
            ),
          ],
          if (!widget.story && _files.any((f) => f.mime?.startsWith('video/') ?? false)) ...[
            _section(tr('Format')),
            Wrap(
              spacing: 8,
              children: [
                for (final (value, label) in [(false, tr('Vidéo')), (true, tr('Reels'))]) ChoiceChip(label: Text(label), selected: _reel == value, onSelected: (_) => setState(() => _reel = value)),
              ],
            ),
          ],
          if (widget.requestId != null)
            Padding(
              padding: const EdgeInsets.only(top: 12),
              child: Text(tr('Livraison privée : seul le client verra ces médias.'), style: const TextStyle(color: TidousColors.muted)),
            ),
          if (!widget.story && widget.requestId == null)
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: Text(tr('Publication privée')),
              subtitle: Text(tr('Visible par vous seul.')),
              value: _private,
              onChanged: (v) => setState(() => _private = v),
            ),
          if (widget.requestId == null) ...[
            _section(tr('Qui peut voir ?')),
            Wrap(
              spacing: 8,
              children: [
                for (final (value, label) in [('free', tr('Gratuit')), ('subscribers', tr('Mes abonnés')), ('paid', tr('Payant à l’unité'))])
                  ChoiceChip(label: Text(label), selected: _access == value, onSelected: (_) => setState(() => _access = value)),
              ],
            ),
            if (_access == 'paid')
              Padding(
                padding: const EdgeInsets.only(top: 12),
                child: PriceFields(htg: _htg, usd: _usd),
              ),
            if (_access == 'subscribers') TextButton.icon(onPressed: () => context.push('/tarifs'), icon: const Icon(Icons.sell_outlined), label: Text(tr('Fixer le prix de mon abonnement'))),
          ],
          if (widget.requestId == null) ScheduleField(value: _publishAt, onChanged: (at) => setState(() => _publishAt = at)),
          _section(tr('Personnes filmées')),
          CheckboxListTile(
            contentPadding: EdgeInsets.zero,
            controlAffinity: ListTileControlAffinity.leading,
            title: Text(tr('Personne n’apparaît')),
            value: _nobody,
            onChanged: (v) => setState(() => _nobody = v ?? false),
          ),
          if (!_nobody) ...[
            CheckboxListTile(
              contentPadding: EdgeInsets.zero,
              controlAffinity: ListTileControlAffinity.leading,
              title: Text(tr('J’apparais')),
              value: _appears,
              onChanged: (v) => setState(() => _appears = v ?? false),
            ),
            for (final p in performers)
              CheckboxListTile(
                contentPadding: EdgeInsets.zero,
                controlAffinity: ListTileControlAffinity.leading,
                title: Text(p.name),
                subtitle: Text(switch (p.status) {
                  'verified' => tr('Vérifiée'),
                  'rejected' => tr('Refusée'),
                  _ => tr('Vérification en attente'),
                }),
                value: _people.contains(p.id),
                onChanged: p.status == 'rejected' ? null : (v) => setState(() => v == true ? _people.add(p.id) : _people.remove(p.id)),
              ),
            OutlinedButton.icon(icon: const Icon(Icons.person_add_alt), label: Text(tr('Ajouter une autre personne')), onPressed: addPerson),
          ],
          const SizedBox(height: 12),
          CheckboxListTile(
            contentPadding: EdgeInsets.zero,
            controlAffinity: ListTileControlAffinity.leading,
            value: _attest,
            onChanged: (v) => setState(() => _attest = v ?? false),
            title: Text(tr('Je détiens les droits et toute personne visible est majeure et consentante.')),
          ),
          if (_error != null)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: Text(_error!, style: TextStyle(color: Theme.of(context).colorScheme.error)),
            ),
          if (_busy)
            Padding(
              padding: const EdgeInsets.only(top: 12),
              child: Column(
                children: [
                  const Loading(),
                  // La barre dit où en est l'envoi.
                  if (_progress > 0 && _progress < 1)
                    Padding(
                      padding: const EdgeInsets.only(top: 8),
                      child: LinearProgressIndicator(value: _progress),
                    ),
                ],
              ),
            ),
          const SizedBox(height: 16),
          FilledButton(onPressed: _busy ? null : _publish, child: Text(_busy ? (_files.length > 1 ? tr('Envoi {0} sur {1}…', [_current, _files.length]) : tr('Envoi en cours…')) : tr('Publier'))),
        ],
      ),
    );
  }
}
