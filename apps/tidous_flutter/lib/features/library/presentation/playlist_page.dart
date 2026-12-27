import '../../../core/widgets/loading.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/i18n/i18n.dart';
import '../../../core/network/api_error.dart';
import '../../video/presentation/video_tile.dart';
import '../data/library.dart';
import 'common.dart';
import 'playlist_form.dart';

/// Contenu d'une liste ; son auteur la renomme, la vide ou l'efface.
class PlaylistPage extends ConsumerWidget {
  const PlaylistPage({super.key, required this.id});
  final String id;

  Future<void> _change(BuildContext context, WidgetRef ref, Future<void> Function(LibraryRepository repo) action) async {
    await run(context, () => action(ref.read(libraryRepositoryProvider)));
    ref
      ..invalidate(playlistProvider(id))
      ..invalidate(playlistsProvider);
  }

  Future<void> _edit(BuildContext context, WidgetRef ref, PlaylistDetail list) async {
    final next = await askPlaylist(context, title: list.title, public: list.public);
    if (next != null && context.mounted) await _change(context, ref, (repo) => repo.rename(id, next.title, next.public));
  }

  Future<void> _delete(BuildContext context, WidgetRef ref) async {
    if (!await confirm(context, tr('Effacer cette liste ? Les vidéos ne sont pas supprimées.')) || !context.mounted) return;
    if (!await run(context, () => ref.read(libraryRepositoryProvider).delete(id))) return;
    ref.invalidate(playlistsProvider);
    if (context.mounted) context.canPop() ? context.pop() : context.go('/listes');
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final detail = ref.watch(playlistProvider(id));
    final list = detail.value;
    return Scaffold(
      appBar: pageBar(
        context,
        list?.title ?? tr('Liste de lecture'),
        actions: [
          if (list?.mine ?? false) ...[
            IconButton(tooltip: tr('Modifier la liste'), icon: const Icon(Icons.edit_outlined), onPressed: () => _edit(context, ref, list!)),
            IconButton(tooltip: tr('Effacer la liste'), icon: const Icon(Icons.delete_outline), onPressed: () => _delete(context, ref)),
          ],
        ],
      ),
      body: detail.when(
        loading: () => const Center(child: Loading()),
        error: (e, _) => Center(child: Text(errorMessage(e))),
        data: (list) => ListView(
          padding: const EdgeInsets.all(16),
          children: [
            Text('@${list.owner} • ${list.public ? tr('Publique') : tr('Privée')}', style: const TextStyle(color: TidousColors.muted)),
            const SizedBox(height: 10),
            if (list.items.isEmpty)
              Padding(
                padding: const EdgeInsets.only(top: 40),
                child: Center(child: Text(tr('Cette liste est vide.'))),
              )
            else ...[
              FilledButton.icon(onPressed: () => context.push('/video/${list.items.first.id}?liste=$id'), icon: const Icon(Icons.play_arrow), label: Text(tr('Lire la liste'))),
              const SizedBox(height: 10),
              for (final v in list.items)
                Row(
                  children: [
                    Expanded(child: VideoTile(v, playlist: id)),
                    if (list.mine)
                      IconButton(tooltip: tr('Retirer de la liste'), icon: const Icon(Icons.close, size: 18), onPressed: () => _change(context, ref, (repo) => repo.setIn(id, v.id, false))),
                  ],
                ),
            ],
          ],
        ),
      ),
    );
  }
}

/// Sous le lecteur, quand on lit une liste : place dans la liste, précédent et suivant.
class PlaylistBar extends ConsumerWidget {
  const PlaylistBar({super.key, required this.playlist, required this.video});
  final String playlist, video;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final list = ref.watch(playlistProvider(playlist)).value;
    final at = list?.items.indexWhere((v) => v.id == video) ?? -1;
    if (list == null || at < 0) return const SizedBox.shrink();
    Widget step(IconData icon, String name, int to) =>
        IconButton(tooltip: name, icon: Icon(icon), onPressed: to < 0 || to >= list.items.length ? null : () => context.replace('/video/${list.items[to].id}?liste=$playlist'));
    return Card(
      color: TidousColors.surface,
      child: ListTile(
        leading: const Icon(Icons.playlist_play, color: TidousColors.pink),
        title: Text(list.title, maxLines: 1, overflow: TextOverflow.ellipsis),
        subtitle: Text(tr('{0} sur {1}', [at + 1, list.items.length])),
        onTap: () => context.push('/listes/$playlist'),
        trailing: Row(mainAxisSize: MainAxisSize.min, children: [step(Icons.skip_previous, tr('Vidéo précédente'), at - 1), step(Icons.skip_next, tr('Vidéo suivante'), at + 1)]),
      ),
    );
  }
}
