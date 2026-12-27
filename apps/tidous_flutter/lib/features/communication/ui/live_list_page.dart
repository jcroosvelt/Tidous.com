import '../../../core/widgets/loading.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/i18n/i18n.dart';
import '../../../core/network/api_error.dart';
import '../../../core/widgets/ui.dart';
import '../../library/presentation/common.dart';
import '../../shell/presentation/nav_bar.dart';
import '../../video/data/video_repository.dart';
import '../data/communication.dart';
import 'start_live_sheet.dart';

/// Les directs en cours ; un créateur vérifié peut en lancer un.
class LiveListPage extends ConsumerWidget {
  const LiveListPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final enabled = ref.watch(modulesProvider).value?.live ?? false;
    Future<void> open(String path, [Object? extra]) async {
      await context.push(path, extra: extra);
      ref.invalidate(livesProvider);
    }

    return Scaffold(
      appBar: pageBar(context, tr('En direct'), actions: [IconButton(tooltip: tr('Actualiser'), icon: const Icon(Icons.refresh), onPressed: () => ref.invalidate(livesProvider))]),
      bottomNavigationBar: const TidousNavBar(),
      floatingActionButton: enabled && ref.watch(creatorProvider)
          ? FloatingActionButton.extended(
              backgroundColor: TidousColors.pink,
              onPressed: () async {
                final access = await showModalBottomSheet<LiveAccess>(context: context, isScrollControlled: true, builder: (_) => const StartLiveSheet());
                if (access != null && context.mounted) await open('/direct/${access.room.id}', access);
              },
              icon: const Icon(Icons.sensors),
              label: Text(tr('Lancer un direct')),
            )
          : null,
      body: !enabled
          ? Center(child: Text(tr('Cette fonction n’est pas encore disponible.')))
          : ref
                .watch(livesProvider)
                .when(
                  loading: () => const Center(child: Loading()),
                  error: (e, _) => Center(child: Text(errorMessage(e))),
                  data: (items) => items.isEmpty
                      ? Center(child: Text(tr('Aucun direct en cours.')))
                      : ListView(
                          padding: const EdgeInsets.all(12),
                          children: [
                            for (final live in items)
                              Card(
                                color: TidousColors.surface,
                                child: ListTile(
                                  leading: Avatar(live.author),
                                  title: Text(live.title),
                                  subtitle: Text(
                                    '@${live.author} · ${tr(live.viewers > 1 ? '{0} spectateurs' : '{0} spectateur', [live.viewers])}${live.subscribers ? ' · ${tr('Abonnés')}' : ''}',
                                  ),
                                  trailing: Icon(live.locked ? Icons.lock_outline : Icons.sensors, color: TidousColors.pink),
                                  onTap: () => live.locked ? context.push('/c/${live.author}') : open('/direct/${live.id}'),
                                ),
                              ),
                          ],
                        ),
                ),
    );
  }
}
