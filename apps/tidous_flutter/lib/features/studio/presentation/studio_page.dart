import '../../../core/widgets/loading.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/i18n/i18n.dart';
import '../../../core/network/api_error.dart';
import '../../library/data/library.dart';
import '../../library/presentation/common.dart';
import '../../video/data/video_repository.dart';
import '../../video/presentation/video_tile.dart';
import '../../social/presentation/profile_widgets.dart';
import 'edit_video_page.dart';

/// Tableau de bord du créateur : ses chiffres et la gestion de ses publications.
class StudioPage extends ConsumerWidget {
  const StudioPage({super.key});

  void _reload(WidgetRef ref) => ref
    ..invalidate(myVideosProvider)
    ..invalidate(studioProvider);

  Future<void> _delete(BuildContext context, WidgetRef ref, Video video) async {
    if (!await confirm(context, tr('Effacer « {0} » ? Cette action est définitive.', [video.title])) || !context.mounted) return;
    await run(context, () => ref.read(libraryRepositoryProvider).deleteVideo(video.id));
    _reload(ref);
  }

  Future<void> _retry(BuildContext context, WidgetRef ref, Video video) async {
    if (await run(context, () => ref.read(libraryRepositoryProvider).retryVideo(video.id)) && context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(tr('Le traitement est relancé.'))));
    }
    _reload(ref);
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final stats = ref.watch(studioProvider);
    final videos = ref.watch(myVideosProvider).value ?? const <Video>[];
    return Scaffold(
      appBar: pageBar(context, tr('Studio')),
      body: stats.when(
        loading: () => const Center(child: Loading()),
        error: (e, _) => Center(child: Text(errorMessage(e))),
        data: (s) => ListView(
          padding: const EdgeInsets.all(16),
          children: [
            LayoutBuilder(
              builder: (context, box) {
                final columns = box.maxWidth >= 700 ? 4 : 2;
                final width = (box.maxWidth - 8 * (columns - 1)) / columns;
                return Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    for (final (label, value) in [
                      (tr('Vues'), s.views),
                      (tr('Vues sur 28 jours'), s.views28),
                      (tr('J’aime'), s.likes),
                      (tr('Commentaires'), s.comments),
                      (tr('Abonnés'), s.followers),
                      (tr('Abonnements actifs'), s.subscribers),
                      (tr('Publications'), s.publications),
                    ])
                      Container(
                        width: width,
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(color: TidousColors.surface, borderRadius: BorderRadius.circular(14)),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text('$value', style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w800)),
                            Text(label, style: const TextStyle(color: TidousColors.muted, fontSize: 12)),
                          ],
                        ),
                      ),
                  ],
                );
              },
            ),
            const SizedBox(height: 12),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                FilledButton.icon(onPressed: () => context.push('/publier'), icon: const Icon(Icons.upload), label: Text(tr('Publier'))),
                FilledButton.tonalIcon(style: quietButton, onPressed: () => context.push('/statistiques'), icon: const Icon(Icons.bar_chart), label: Text(tr('Statistiques'))),
                FilledButton.tonalIcon(style: quietButton, onPressed: () => context.push('/revenus'), icon: const Icon(Icons.account_balance_wallet_outlined), label: Text(tr('Mes revenus'))),
                FilledButton.tonalIcon(style: quietButton, onPressed: () => context.push('/tarifs'), icon: const Icon(Icons.sell_outlined), label: Text(tr('Mes tarifs'))),
                FilledButton.tonalIcon(style: quietButton, onPressed: () => context.push('/adresse'), icon: const Icon(Icons.link), label: Text(tr('Mon adresse'))),
              ],
            ),
            const SizedBox(height: 18),
            Text(tr('Mes publications'), style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
            if (videos.isEmpty)
              Padding(
                padding: const EdgeInsets.only(top: 24),
                child: Center(child: Text(tr('Aucune publication pour le moment.'))),
              ),
            for (final v in videos) ...[
              VideoTile(v, showStatus: true),
              if (v.status == 'failed')
                Align(
                  alignment: Alignment.centerLeft,
                  child: FilledButton.tonalIcon(style: quietButton, onPressed: () => _retry(context, ref, v), icon: const Icon(Icons.autorenew), label: Text(tr('Relancer le traitement'))),
                ),
              Row(
                children: [
                  Icon(Icons.visibility_outlined, size: 16, color: TidousColors.muted, semanticLabel: tr('Vues')),
                  Text(' ${v.views}   ', style: const TextStyle(color: TidousColors.muted)),
                  Icon(Icons.thumb_up_outlined, size: 16, color: TidousColors.muted, semanticLabel: tr('J’aime')),
                  Text(' ${v.likes}   ', style: const TextStyle(color: TidousColors.muted)),
                  Icon(Icons.chat_bubble_outline, size: 16, color: TidousColors.muted, semanticLabel: tr('Commentaires')),
                  Text(' ${v.comments}', style: const TextStyle(color: TidousColors.muted)),
                  const Spacer(),
                  if (v.status != 'removed')
                    IconButton(
                      tooltip: tr('Modifier'),
                      icon: const Icon(Icons.edit_outlined, size: 20),
                      onPressed: () async {
                        await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => EditVideoPage(v)));
                        _reload(ref);
                      },
                    ),
                  IconButton(tooltip: tr('Effacer'), icon: const Icon(Icons.delete_outline, size: 20), onPressed: () => _delete(context, ref, v)),
                ],
              ),
              const Divider(height: 1),
            ],
          ],
        ),
      ),
    );
  }
}
