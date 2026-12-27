import '../../../core/widgets/loading.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/i18n/i18n.dart';
import '../../../core/network/api_error.dart';
import '../../video/presentation/video_tile.dart';
import '../data/library.dart';
import 'common.dart';

/// Ce que l'on a regardé, du plus récent au plus ancien.
class HistoryPage extends ConsumerWidget {
  const HistoryPage({super.key});

  Future<void> _forget(BuildContext context, WidgetRef ref, [String? id]) async {
    if (id == null && !await confirm(context, tr('Effacer tout l’historique ?'))) return;
    if (!context.mounted) return;
    await run(context, () => ref.read(libraryRepositoryProvider).forget(id));
    ref.invalidate(historyProvider);
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final history = ref.watch(historyProvider);
    return Scaffold(
      appBar: pageBar(
        context,
        tr('Historique'),
        actions: [if (history.value?.isNotEmpty ?? false) IconButton(tooltip: tr('Tout effacer'), icon: const Icon(Icons.delete_sweep_outlined), onPressed: () => _forget(context, ref))],
      ),
      body: history.when(
        loading: () => const Center(child: Loading()),
        error: (e, _) => Center(child: Text(errorMessage(e))),
        data: (items) => items.isEmpty
            ? Center(child: Text(tr('Aucune vidéo regardée.')))
            : ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  for (final v in items)
                    Row(
                      children: [
                        Expanded(child: VideoTile(v)),
                        IconButton(tooltip: tr('Retirer de l’historique'), icon: const Icon(Icons.close, size: 18), onPressed: () => _forget(context, ref, v.id)),
                      ],
                    ),
                ],
              ),
      ),
    );
  }
}
