import '../../../core/widgets/loading.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/i18n/i18n.dart';
import '../../../core/network/api_error.dart';
import '../../library/presentation/common.dart';
import '../data/communication.dart';
import 'call_page.dart';

/// Les appels vidéo payés qui restent à faire, puis l'historique.
class CallsPage extends ConsumerWidget {
  const CallsPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final video = ref.watch(modulesProvider).value?.video ?? false;
    Future<void> call(String username) async {
      await startCall(context, ref, username);
      ref.invalidate(callsProvider);
    }

    return Scaffold(
      appBar: pageBar(context, tr('Appels')),
      body: !video
          ? Center(child: Text(tr('Cette fonction n’est pas encore disponible.')))
          : ref
                .watch(callsProvider)
                .when(
                  loading: () => const Center(child: Loading()),
                  error: (e, _) => Center(child: Text(errorMessage(e))),
                  data: (calls) => calls.due.isEmpty && calls.items.isEmpty
                      ? Center(child: Text(tr('Aucun appel pour le moment.')))
                      : ListView(
                          padding: const EdgeInsets.all(12),
                          children: [
                            for (final d in calls.due)
                              Card(
                                color: TidousColors.surface,
                                child: ListTile(
                                  title: Text('@${d.with_}'),
                                  subtitle: Text(d.bought ? tr('Appel payé, à faire') : tr('Vous a acheté un appel')),
                                  trailing: IconButton.filled(tooltip: tr('Appel vidéo'), icon: const Icon(Icons.videocam), onPressed: () => call(d.with_)),
                                ),
                              ),
                            for (final c in calls.items)
                              ListTile(
                                leading: Icon(c.outgoing ? Icons.call_made : Icons.call_received, color: c.status == 'ended' ? TidousColors.pink : TidousColors.muted),
                                title: Text('@${c.with_}'),
                                subtitle: Text(
                                  [
                                    '${c.at.day.toString().padLeft(2, '0')}/${c.at.month.toString().padLeft(2, '0')} ${c.at.hour}:${c.at.minute.toString().padLeft(2, '0')}',
                                    switch (c.status) {
                                      'missed' => c.outgoing ? tr('Pas de réponse') : tr('Appel manqué'),
                                      'declined' => tr('Appel refusé'),
                                      _ when c.seconds != null => '${c.seconds! ~/ 60}:${'${c.seconds! % 60}'.padLeft(2, '0')}',
                                      _ => tr('En cours'),
                                    },
                                  ].join(' · '),
                                  style: const TextStyle(color: TidousColors.muted, fontSize: 12),
                                ),
                              ),
                          ],
                        ),
                ),
    );
  }
}
