import '../../../core/widgets/loading.dart';
import '../../../core/i18n/i18n.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/network/api_error.dart';
import '../data/video_repository.dart';
import 'video_tile.dart';

/// Publications enregistrées pour plus tard.
class SavedPage extends ConsumerWidget {
  const SavedPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) => Scaffold(
    appBar: AppBar(
      leading: IconButton(tooltip: tr('Retour'), icon: const Icon(Icons.arrow_back), onPressed: () => context.canPop() ? context.pop() : context.go('/')),
      title: Text(tr('Enregistrés')),
    ),
    body: ref
        .watch(savedProvider)
        .when(
          loading: () => const Center(child: Loading()),
          error: (e, _) => Center(child: Text(errorMessage(e))),
          data: (items) => items.isEmpty ? Center(child: Text(tr('Aucune publication enregistrée.'))) : ListView(padding: const EdgeInsets.all(16), children: [for (final v in items) VideoTile(v)]),
        ),
  );
}
