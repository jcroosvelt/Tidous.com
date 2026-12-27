import '../../../core/widgets/loading.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/i18n/i18n.dart';
import '../../../core/network/api_error.dart';
import '../data/library.dart';
import 'common.dart';
import 'playlist_form.dart';

class PlaylistCard extends StatelessWidget {
  const PlaylistCard(this.list, {super.key, this.showVisibility = true});
  final Playlist list;
  final bool showVisibility;

  @override
  Widget build(BuildContext context) => Card(
    color: TidousColors.surface,
    child: ListTile(
      leading: const Icon(Icons.playlist_play, color: TidousColors.pink, size: 30),
      title: Text(list.title, style: const TextStyle(fontWeight: FontWeight.w700)),
      subtitle: Text(
        [
          tr(list.count > 1 ? '{0} vidéos' : '{0} vidéo', [list.count]),
          if (showVisibility) list.public ? tr('Publique') : tr('Privée'),
        ].join(' • '),
      ),
      trailing: const Icon(Icons.chevron_right),
      onTap: () => context.push('/listes/${list.id}'),
    ),
  );
}

class PlaylistsPage extends ConsumerWidget {
  const PlaylistsPage({super.key});

  Future<void> _create(BuildContext context, WidgetRef ref) async {
    final list = await askPlaylist(context);
    if (list == null || !context.mounted) return;
    await run(context, () => ref.read(libraryRepositoryProvider).create(list.title, list.public));
    ref.invalidate(playlistsProvider);
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) => Scaffold(
    appBar: pageBar(context, tr('Listes de lecture')),
    floatingActionButton: FloatingActionButton.extended(onPressed: () => _create(context, ref), icon: const Icon(Icons.add), label: Text(tr('Nouvelle liste'))),
    body: ref
        .watch(playlistsProvider)
        .when(
          loading: () => const Center(child: Loading()),
          error: (e, _) => Center(child: Text(errorMessage(e))),
          data: (lists) => lists.isEmpty
              ? Center(child: Text(tr('Aucune liste pour le moment.')))
              : ListView(padding: const EdgeInsets.fromLTRB(16, 16, 16, 96), children: [for (final l in lists) PlaylistCard(l)]),
        ),
  );
}
