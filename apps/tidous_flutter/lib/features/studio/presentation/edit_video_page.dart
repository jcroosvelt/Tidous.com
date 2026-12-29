import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/i18n/i18n.dart';
import '../../billing/data/billing.dart';
import '../../billing/presentation/price_fields.dart';
import '../../library/data/library.dart';
import '../../library/presentation/common.dart';
import '../../video/data/video_repository.dart';
import '../../video/presentation/schedule_field.dart';

/// Titre, légende, visibilité et accès d'une publication déjà envoyée.
class EditVideoPage extends ConsumerStatefulWidget {
  const EditVideoPage(this.video, {super.key});
  final Video video;

  @override
  ConsumerState<EditVideoPage> createState() => _EditVideoPageState();
}

class _EditVideoPageState extends ConsumerState<EditVideoPage> {
  late final _title = TextEditingController(text: widget.video.title);
  late final _description = TextEditingController(text: widget.video.description);
  late final _htg = TextEditingController(text: _amount(widget.video.fixedPriceHtg));
  late final _usd = TextEditingController(text: _amount(widget.video.priceUsd));
  late String _access = widget.video.access;
  late bool _private = widget.video.visibility == 'private';
  bool _busy = false;
  late DateTime? _publishAt = widget.video.publishAt;

  /// Seule une publication jamais mise en ligne se programme.
  bool get _waiting => widget.video.publishedAt == null && widget.video.status != 'removed' && !widget.video.isStory;

  static String _amount(int? cents) => cents == null ? '' : (cents % 100 == 0 ? '${cents ~/ 100}' : (cents / 100).toStringAsFixed(2));

  @override
  void dispose() {
    for (final c in [_title, _description, _htg, _usd]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _save() async {
    final messenger = ScaffoldMessenger.of(context);
    final paid = _access == 'paid';
    if (_title.text.trim().length < 3) {
      messenger.showSnackBar(SnackBar(content: Text(tr('Donnez un titre d’au moins 3 caractères.'))));
      return;
    }
    if (paid && (parsePrice(_usd.text) == null || (_htg.text.trim().isNotEmpty && parsePrice(_htg.text) == null))) {
      messenger.showSnackBar(SnackBar(content: Text(tr('Indiquez un prix valide.'))));
      return;
    }
    final reschedule = _waiting && _publishAt != widget.video.publishAt;
    if (reschedule && _publishAt != null && !validSchedule(_publishAt!)) {
      messenger.showSnackBar(SnackBar(content: Text(tr('Choisissez une date à venir, dans les 90 jours.'))));
      return;
    }
    setState(() => _busy = true);
    final saved = await run(
      context,
      () => ref
          .read(libraryRepositoryProvider)
          .editVideo(
            widget.video.id,
            title: _title.text,
            description: _description.text,
            private: _private,
            access: _access,
            priceHtg: paid ? parsePrice(_htg.text) : null,
            priceUsd: paid ? parsePrice(_usd.text) : null,
            reschedule: reschedule,
            publishAt: _publishAt,
          ),
    );
    if (!mounted) return;
    setState(() => _busy = false);
    if (!saved) return;
    messenger.showSnackBar(SnackBar(content: Text(tr('Modifications enregistrées.'))));
    Navigator.of(context).pop();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      leading: IconButton(tooltip: tr('Retour'), icon: const Icon(Icons.arrow_back), onPressed: () => Navigator.of(context).pop()),
      title: Text(tr('Modifier la publication')),
    ),
    body: ListView(
      padding: const EdgeInsets.all(16),
      children: [
        TextField(
          controller: _title,
          maxLength: 120,
          decoration: InputDecoration(labelText: tr('Titre')),
        ),
        TextField(
          controller: _description,
          maxLength: 2000,
          maxLines: 3,
          decoration: InputDecoration(labelText: tr('Légende')),
        ),
        SwitchListTile(
          contentPadding: EdgeInsets.zero,
          title: Text(tr('Publication privée')),
          subtitle: Text(tr('Visible par vous seul.')),
          value: _private,
          onChanged: (v) => setState(() => _private = v),
        ),
        Text(tr('Qui peut voir ?'), style: const TextStyle(fontWeight: FontWeight.w800)),
        const SizedBox(height: 8),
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
        if (_waiting) ScheduleField(value: _publishAt, onChanged: (at) => setState(() => _publishAt = at)),
        const SizedBox(height: 8),
        Text(
          tr('Un titre ou une légende avec un mot surveillé retire la publication du fil jusqu’à la décision de l’administration.'),
          style: const TextStyle(color: TidousColors.muted, fontSize: 12),
        ),
        const SizedBox(height: 16),
        FilledButton(onPressed: _busy ? null : _save, child: Text(tr('Enregistrer les modifications'))),
      ],
    ),
  );
}
